"""Fetch and validate one page of the public OffSec leaderboard."""
import http.client
import json
import time
import urllib.error
import urllib.parse
import urllib.request

API = "https://portal.offsec.com/services/competitions/v1/leaderboard/global"
PAGE_SIZE = 1000
PAGE_OVERLAP = 300
RETRIES = 5
RETRYABLE_STATUS_CODES = (408, 425, 429, 500, 502, 503, 504)


class InvalidLeaderboardPage(ValueError):
    """An API response was decoded but cannot be used for a snapshot."""


def validate_page(payload, offset):
    if not isinstance(payload, dict):
        raise InvalidLeaderboardPage("Expected a JSON object.")
    rows = payload.get("data")
    if not isinstance(rows, list) or not rows or not all(isinstance(row, dict) for row in rows):
        raise InvalidLeaderboardPage("Expected a nonempty list of accounts in 'data'.")
    count = payload.get("count")
    if not isinstance(count, int) or isinstance(count, bool) or count < 1:
        raise InvalidLeaderboardPage("Expected a positive integer in 'count'.")
    has_next = payload.get("hasNext")
    if not isinstance(has_next, bool):
        raise InvalidLeaderboardPage("Expected a boolean in 'hasNext'.")
    if has_next and offset + PAGE_SIZE - PAGE_OVERLAP >= count:
        raise InvalidLeaderboardPage("Next page would start beyond the reported account count.")


def fetch_page(offset, *, user_agent, country_code=None):
    params = {"limit": PAGE_SIZE, "offset": offset, "timeFilter": "ALL_TIME"}
    if country_code:
        params["countryCode"] = country_code
    request = urllib.request.Request(
        f"{API}?{urllib.parse.urlencode(params)}", headers={"User-Agent": user_agent}
    )
    scope = country_code or "global"
    for attempt in range(1, RETRIES + 1):
        delay = 2 ** (attempt - 1)
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                payload = json.load(response)
            validate_page(payload, offset)
            return payload
        except urllib.error.HTTPError as error:
            if error.code not in RETRYABLE_STATUS_CODES or attempt == RETRIES:
                raise
            retry_after = error.headers.get("Retry-After", "") if error.headers else ""
            if retry_after.isdecimal():
                delay = int(retry_after) or delay
            reason = f"HTTP {error.code}"
        except (InvalidLeaderboardPage, json.JSONDecodeError, http.client.HTTPException, OSError) as error:
            reason = str(error)
            if attempt == RETRIES:
                raise RuntimeError(
                    f"OffSec {scope} page at offset {offset} failed after {RETRIES} attempts: {reason}"
                ) from error
        print(
            f"OffSec {scope} page at offset {offset}, attempt {attempt}/{RETRIES}: "
            f"{reason} Retrying in {delay}s.",
            flush=True,
        )
        time.sleep(delay)
