'use strict';

const layouts = {
  single: ['Single drive (not RAID)', 'No other drive holds a copy.'],
  r0: ['RAID 0 · striping', 'Losing any drive loses part of every full stripe.'],
  r1: ['RAID 1 · mirroring', 'Every remaining member holds a complete copy.'],
  r2: ['RAID 2 · historical', 'This Hamming (7,4) example reconstructs one missing bit stream.'],
  r3: ['RAID 3 · historical', 'A dedicated parity drive protects one missing member of the byte-striped layout.'],
  r4: ['RAID 4 · dedicated parity', 'One dedicated block-parity drive protects against a single failure.'],
  r5: ['RAID 5 · distributed parity', 'Each stripe can reconstruct one missing chunk.'],
  r6: ['RAID 6 · dual parity', 'Each stripe can reconstruct any two missing chunks.'],
  r7: ['RAID 7 · proprietary', 'No generic capacity, stripe map or failure guarantee. Consult the specific product.'],
  r10: ['RAID 10 · striped mirrors', 'Every mirror pair must retain at least one member.'],
};

function compare(level, sizes, failed) {
  const unsupported = (reason) => ({ reason });
  const n = sizes.length;
  if (n < 1 || n > 7 || Array.from(sizes).some(size => !Number.isFinite(size) || size < 0.01 || size > 1000 || Math.round(size * 100) / 100 !== size)) {
    return unsupported('Enter 1–7 drives and 0.01–1,000 TB per drive (up to two decimal places).');
  }
  // ponytail: constrain every member to the smallest drive; no RAID 0 zones or vendor pooling.
  const hundredths = sizes.map(size => Math.round(size * 100));
  const member = Math.min(...hundredths);
  const raw = hundredths.reduce((sum, size) => sum + size, 0);
  if (level === 'r7') return unsupported(layouts.r7[1]);
  if (level === 'single' && n !== 1) return unsupported('Set the drive count to 1 for a stand-alone drive.');
  if (level === 'r2' && n !== 7) return unsupported('Set the drive count to 7 for the historical Hamming (7,4) example.');
  if (level === 'r10' && (n < 4 || n % 2 !== 0)) return unsupported('Use 4 or 6 drives for the two-drive mirror pairs in this lab.');
  const minimum = { r0: 2, r1: 2, r3: 3, r4: 3, r5: 3, r6: 4 }[level] ?? 1;
  if (n < minimum) return unsupported(`Use at least ${minimum} drives for this layout.`);

  const parity = { r3: 1, r4: 1, r5: 1, r6: 2 }[level] ?? 0;
  const units = { r1: 1, r2: 4, r10: n / 2 }[level] ?? n - parity;
  const columns = Array.from({ length: n }, (_, i) => i);
  const losses = columns.filter(i => failed.has(i)).length;
  const readable = level === 'r10'
    ? columns.every(i => !failed.has(i) || !failed.has(i ^ 1))
    : losses <= ({ r1: n - 1, r2: 1 }[level] ?? parity);
  // ponytail: schematic stripes, not controller placement algorithms or parity math.
  const rows = Array.from({ length: level === 'r2' ? 1 : 3 }, (_, row) => {
    let chunk = row * units;
    const p = level === 'r5' || level === 'r6' ? n - 1 - row : n - 1;
    return columns.map(i => {
      if (level === 'r2') return ['C1', 'C2', 'A', 'C4', 'B', 'C', 'D'][i];
      if (parity && i === p) return `P${row + 1}`;
      if (parity === 2 && i === (p + n - 1) % n) return `Q${row + 1}`;
      if (level === 'r1') return String.fromCharCode(65 + row);
      if (level === 'r10') return String.fromCharCode(65 + chunk + Math.floor(i / 2));
      return String.fromCharCode(65 + chunk++);
    });
  });
  return {
    capacity: units * member / 100,
    protection: (n - units) * member / 100,
    unused: (raw - n * member) / 100,
    unusedByDrive: hundredths.map(size => (size - member) / 100),
    raw: raw / 100,
    memberSize: member / 100,
    rows,
    status: !losses ? 'Healthy' : readable ? 'Degraded · readable' : 'Unavailable',
  };
}

if (typeof module !== 'undefined') module.exports = compare;

if (typeof document !== 'undefined') {
  const $ = id => document.getElementById(id);
  const count = $('count');
  const size = $('size');
  const mode = $('drive-mode');
  const levels = [$('left'), $('right')];
  const failures = $('failures');
  const format = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });
  const tb = value => `${format.format(value)} TB`;
  const presets = [[8, 'HDD'], [8, 'HDD'], [4, 'SATA SSD'], [2, 'NVMe SSD']];
  const editor = $('drive-editor');
  // Build the seven possible slots once so edits survive changes to the active drive count.
  const drives = Array.from({ length: 7 }, (_, i) => {
    const row = editor.insertRow();
    const [capacity, media] = presets[i] ?? [4, 'HDD'];
    row.innerHTML = `<th scope="row">D${i + 1}</th>
      <td><select aria-label="D${i + 1} drive type">
        <option>HDD</option><option>SATA SSD</option><option>SAS SSD</option><option>NVMe SSD</option>
      </select></td>
      <td><select aria-label="D${i + 1} size preset"><option value="">Custom</option></select></td>
      <td><input aria-label="D${i + 1} capacity in TB" type="number" min="0.01" max="1000" step="0.01" required></td>`;
    const [type, preset] = row.querySelectorAll('select');
    const input = row.querySelector('input');
    type.value = media;
    input.value = capacity;
    function syncPreset() {
      const value = String(input.valueAsNumber);
      preset.value = Array.from(preset.options).some(option => option.value === value) ? value : '';
    }
    function updatePresets() {
      const choices = type.value === 'HDD' ? [2, 4, 8, 12, 16] : [0.48, 0.96, 1.92, 3.84, 7.68];
      preset.replaceChildren(new Option('Custom', ''), ...choices.map(value => new Option(`${value} TB`, value)));
      syncPreset();
    }
    type.addEventListener('change', updatePresets);
    preset.addEventListener('change', () => {
      if (preset.value) input.value = preset.value;
      else input.focus();
      render();
    });
    input.addEventListener('input', syncPreset);
    updatePresets();
    return { row, type, input };
  });
  if (new URLSearchParams(location.search).get('mode') === 'mixed') mode.value = 'mixed';
  let previousCount;

  for (const [index, select] of levels.entries()) {
    for (const [value, [name]] of Object.entries(layouts)) select.add(new Option(name, value));
    select.value = index === 0 ? 'r5' : 'r10';
    select.addEventListener('change', render);
  }

  function render() {
    const n = count.valueAsNumber;
    const countValid = count.validity.valid;
    const mixed = mode.value === 'mixed';
    const active = countValid ? drives.slice(0, n) : [];
    const sizes = mixed ? active.map(drive => drive.input.valueAsNumber) : active.map(() => size.valueAsNumber);
    const valid = countValid && (mixed ? active.every(drive => drive.input.validity.valid) : size.validity.valid);
    $('equal-size').hidden = mixed;
    $('mixed-drives').hidden = !mixed || !countValid;
    drives.forEach(({ row }, i) => { row.hidden = i >= active.length; });
    $('input-message').textContent = valid ? '' : 'Enter a whole drive count from 1 to 7 and 0.01 to 1,000 TB for each capacity (up to two decimal places).';
    const media = new Set(active.map(drive => drive.type.value));
    $('media-warning').textContent = media.size < 2 ? '' : media.has('HDD')
      ? 'HDDs and SSDs are mixed. Some controllers prohibit this. If supported, slower members can limit writes or rebuilds. Consider separate pools.'
      : 'SSD interfaces differ. Verify that the controller, backplane and software support these drives together. The lab does not predict performance.';
    $('fewer').disabled = countValid && n === 1;
    $('more').disabled = countValid && n === 7;
    if (countValid && n !== previousCount) {
      while (failures.children.length > n) failures.lastElementChild.remove();
      while (failures.children.length < n) {
        const label = document.createElement('label');
        const box = document.createElement('input');
        box.type = 'checkbox';
        label.append(box, `D${failures.children.length + 1}`);
        failures.append(label);
      }
      previousCount = n;
    }
    failures.closest('fieldset').disabled = !valid;
    const failed = new Set();
    failures.querySelectorAll('input').forEach((box, i) => { if (box.checked) failed.add(i); });
    $('clear').disabled = !failed.size;
    const bays = $('drive-bays');
    bays.hidden = !valid;
    bays.replaceChildren(...sizes.map((capacity, i) => {
      const bay = document.createElement('li');
      const number = document.createElement('strong');
      number.textContent = `D${i + 1}`;
      bay.classList.toggle('failed', failed.has(i));
      bay.append(number, tb(capacity));
      if (mixed) bay.append(document.createElement('br'), active[i].type.value);
      if (failed.has(i)) bay.append(document.createElement('br'), 'Failed');
      return bay;
    }));
    let accounting;
    for (const select of levels) {
      const result = $(`${select.id}-result`);
      const map = $(`${select.id}-map`);
      const bar = $(`${select.id}-bar`);
      const layout = valid ? compare(select.value, sizes, failed) : { reason: 'Set valid drive inputs to compare layouts.' };
      result.replaceChildren();
      map.replaceChildren();
      bar.replaceChildren();
      if (layout.reason) {
        result.textContent = layout.reason;
        map.textContent = 'No stripe diagram for this selection.';
        continue;
      }
      const title = document.createElement('strong');
      title.textContent = `${layout.status} · ${tb(layout.capacity)} configured`;
      result.append(title, layouts[select.value][1]);
      if (mixed) {
        accounting = layout;
        const split = document.createElement('span');
        split.className = 'capacity-split';
        split.textContent = `${tb(layout.protection)} for protection · ${tb(layout.unused)} outside this array`;
        result.append(split);
      }
      const parts = [['Useful', layout.capacity], ['Protection', layout.protection], ['Unused', layout.unused]];
      const track = document.createElement('div');
      track.className = 'capacity-bar';
      track.setAttribute('aria-hidden', 'true');
      for (const [label, value] of parts) {
        const segment = document.createElement('span');
        segment.className = `segment key-${label.toLowerCase()}`;
        segment.style.width = `${100 * value / layout.raw}%`;
        track.append(segment);
      }
      const labels = document.createElement('p');
      labels.className = 'bar-values';
      labels.textContent = parts.map(([label, value]) => `${label}: ${tb(value)}`).join(' · ');
      bar.append(track, labels);
      // Values below come only from validated integers, the finite stripe map and fixed labels.
      const headers = layout.rows[0].map((_, i) => `<th scope="col"${failed.has(i) ? ' class="failed"' : ''}>D${i + 1}</th>`).join('');
      const rows = layout.rows.map((row, i) => `<tr><th scope="row">${i + 1}</th>${row.map((chunk, col) =>
        failed.has(col) ? `<td class="failed" aria-label="Missing ${chunk}">×<small>${chunk}</small></td>`
          : `<td${/^[PQC]\d/.test(chunk) ? ' class="check"' : ''}>${chunk}</td>`).join('')}</tr>`).join('');
      map.innerHTML = `<table class="stripes"><caption>Example stripes by drive</caption><thead><tr><th scope="col">Row</th>${headers}</tr></thead><tbody>${rows}</tbody></table>`;
    }
    $('drive-accounting').hidden = !accounting;
    if (accounting) {
      $('member-summary').textContent = `${tb(accounting.raw)} raw · ${tb(accounting.memberSize)} enrolled per drive`;
      $('unused-tails').textContent = accounting.unusedByDrive.map((value, i) => `D${i + 1}: ${tb(value)}`).join(' · ');
    }
  }

  for (const [id, delta] of [['fewer', -1], ['more', 1]]) {
    $(id).addEventListener('click', () => {
      count.value = Math.min(7, Math.max(1, (count.validity.valid ? count.valueAsNumber : previousCount ?? 4) + delta));
      render();
    });
  }
  for (const input of [count, size]) input.addEventListener('input', render);
  mode.addEventListener('change', render);
  editor.addEventListener('input', render);
  failures.addEventListener('change', render);
  $('clear').addEventListener('click', () => {
    failures.querySelectorAll('input').forEach(box => { box.checked = false; });
    if (!failures.closest('fieldset').disabled) failures.querySelector('input').focus();
    render();
  });
  $('lab').hidden = false;
  render();
}
