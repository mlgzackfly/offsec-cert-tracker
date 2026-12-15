function renderBarChart(list, rows, maximum = Math.max(1, ...rows.map(row => Math.abs(row.value)))) {
  list.replaceChildren(...rows.map(({ label, value, display, detail, link }) => {
    const row = document.createElement('li');
    row.classList.toggle('chart-bar-negative', value < 0);
    const entry = link || document.createElement('div');
    entry.className = 'chart-bar-entry';
    const heading = document.createElement('div');
    heading.className = 'chart-bar-heading';
    const name = document.createElement('span');
    name.textContent = label;
    const amount = document.createElement('strong');
    amount.textContent = display;
    heading.append(name, amount);
    const track = document.createElement('div');
    track.className = 'chart-bar-track';
    track.setAttribute('aria-hidden', 'true');
    const fill = document.createElement('span');
    fill.style.width = `${Math.min(100, Math.abs(value) / maximum * 100)}%`;
    track.append(fill);
    entry.append(heading, track);
    if (detail) {
      const description = document.createElement('small');
      description.textContent = detail;
      entry.append(description);
    }
    row.append(entry);
    return row;
  }));
}

function createTimeline(svg, output, formatNumber, formatReading) {
  const dayMs = 86400000;
  const marker = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  marker.classList.add('chart-marker');
  marker.setAttribute('aria-hidden', 'true');
  let counts = new Map();
  let firstDay;
  let lastDay;
  let selectedDay;
  let layout;

  function inspect(day) {
    selectedDay = Math.max(firstDay, Math.min(lastDay, day));
    const date = new Date(selectedDay * dayMs).toISOString().slice(0, 10);
    const count = counts.get(selectedDay);
    const reading = formatReading(date, count);
    if (output.textContent !== reading) output.textContent = reading;
    const { x, y, top, bottom } = layout;
    const position = x(selectedDay);
    marker.innerHTML = `<line class="chart-guide" x1="${position}" x2="${position}" y1="${top}" y2="${bottom}"/>`
      + (count === undefined ? '' : `<circle class="chart-dot" cx="${position}" cy="${y(count)}" r="4"/>`);
  }

  function draw() {
    const width = svg.clientWidth;
    const height = svg.clientHeight;
    if (!width || !height || !counts.size) return;
    const values = [...counts.values()];
    const minimum = Math.min(...values);
    const maximum = Math.max(...values);
    const rawStep = Math.max(1, (maximum - minimum) / 3);
    const magnitude = 10 ** Math.floor(Math.log10(rawStep));
    const step = [1, 2, 5, 10].find(size => size * magnitude >= rawStep) * magnitude;
    const lower = Math.max(0, Math.floor((minimum - step / 2) / step) * step);
    const upper = Math.ceil((maximum + step / 2) / step) * step;
    const left = Math.max(43, formatNumber(upper).length * 7 + 10);
    const right = width - 12;
    const top = 13;
    const bottom = height - 32;
    const plotWidth = right - left;
    const span = lastDay - firstDay;
    const x = day => left + (span ? (day - firstDay) / span : 0.5) * plotWidth;
    const y = count => bottom - (count - lower) / (upper - lower) * (bottom - top);
    layout = { left, plotWidth, x, y, top, bottom };
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);

    let markup = '';
    for (let count = lower; count <= upper; count += step) {
      const lineY = y(count);
      markup += `<line class="gridline" x1="${left}" x2="${right}" y1="${lineY}" y2="${lineY}"/>`
        + `<text class="axis-label" x="${left - 7}" y="${lineY + 4}" text-anchor="end">${formatNumber(count)}</text>`;
    }

    const tickCount = Math.min(Math.floor(plotWidth / 75), span);
    for (let index = 0; index <= tickCount; index += 1) {
      const day = tickCount ? firstDay + Math.round(index * span / tickCount) : firstDay;
      const date = new Date(day * dayMs).toISOString().slice(5, 10);
      const anchor = index === 0 ? 'start' : index === tickCount ? 'end' : 'middle';
      markup += `<text class="axis-date-label" x="${x(day)}" y="${height - 7}" text-anchor="${anchor}">${date}</text>`;
    }

    const points = Array.from(counts, ([day, value]) => [x(day), y(value)]);
    const [[firstX, firstY]] = points;
    if (points.length === 1) {
      markup += `<circle class="chart-point" cx="${firstX}" cy="${firstY}" r="3"/>`;
    } else {
      const path = [`M ${firstX} ${firstY}`];
      for (let index = 1; index < points.length; index += 1) {
        const [previousX, previousY] = points[index - 1];
        const [pointX, pointY] = points[index];
        const middleX = (previousX + pointX) / 2;
        path.push(`C ${middleX} ${previousY} ${middleX} ${pointY} ${pointX} ${pointY}`);
      }
      markup += `<path class="chart-line" d="${path.join(' ')}"/>`;
    }
    svg.innerHTML = markup;
    svg.append(marker);
    inspect(selectedDay);
  }

  svg.addEventListener('click', event => {
    if (!layout) return;
    const bounds = svg.getBoundingClientRect();
    const fraction = (event.clientX - bounds.left - layout.left) / layout.plotWidth;
    inspect(Math.round(firstDay + fraction * (lastDay - firstDay)));
  });
  svg.addEventListener('keydown', event => {
    if (!layout) return;
    const targets = {
      ArrowLeft: selectedDay - 1, ArrowRight: selectedDay + 1, Home: firstDay, End: lastDay
    };
    if (!Object.hasOwn(targets, event.key)) return;
    event.preventDefault();
    inspect(targets[event.key]);
  });
  new ResizeObserver(draw).observe(svg);

  return {
    setData(entries, days) {
      if (!entries.length) return;
      lastDay = Date.parse(entries.at(-1)[0]) / dayMs;
      const initialDay = Date.parse(entries[0][0]) / dayMs;
      firstDay = days ? Math.max(initialDay, lastDay - days + 1) : initialDay;
      counts = new Map(entries.map(([date, value]) => [Date.parse(date) / dayMs, Number(value)])
        .filter(([day]) => day >= firstDay));
      selectedDay = lastDay;
      draw();
    }
  };
}
