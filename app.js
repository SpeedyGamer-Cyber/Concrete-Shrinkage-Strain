const state = { chart: null };

function showFormErrors(errors){
  const box = document.getElementById('formErrors');
  if (!box) return;

  box.innerHTML = `
    <ul>
      ${errors.map(e => `<li>${e}</li>`).join('')}
    </ul>
  `;
  box.hidden = errors.length === 0;
}

function clearFormErrors(){
  const box = document.getElementById('formErrors');
  if (!box) return;
  box.innerHTML = '';
  box.hidden = true;
}

function getCementParams(code) {
  switch (code) {
    case 'S': return { ads1: 3, ads2: 0.13 };
    case 'R': return { ads1: 6, ads2: 0.11 };
    default : return { ads1: 4, ads2: 0.12 }; // N
  }
}

function khFromH0(h0) {
  if (h0 < 150) return 1.00;
  if (h0 < 250) return 0.85;
  if (h0 < 500) return 0.75;
  return 0.70;
}

function computeAtAge(params, t) {
  const { fck, RH, Ac, u, ts, cement } = params;
  const { ads1, ads2 } = getCementParams(cement);
  const fcm = fck + 8;                 // MPa
  const h0  = 2 * Ac / u;              // mm
  const kh  = khFromH0(h0);

  // Relative humidity factor used within eps_cd0
  const betaRH = 1.55 * (1 - Math.pow(RH / 100, 3));

  // Nominal drying shrinkage (t→∞)
  const eps_cd0 = 0.85 * ((220 + 110 * ads1) * Math.exp(-ads2 * (fcm / 10))) * betaRH * 1e-6;

  // Drying development beta_ds(t,ts)
  const td = Math.max(0, t - ts);
  const beta_ds = td / (td + 0.04 * Math.pow(h0, 3/2));

  const eps_cd_t = beta_ds * kh * eps_cd0;

  // Autogenous shrinkage
  const beta_as = 1 - Math.exp(-0.2 * Math.sqrt(Math.max(0, t)));
  const eps_ca_inf = 2.5 * (fck - 10) * 1e-6;
  const eps_ca_t = beta_as * eps_ca_inf;

  const eps_cs_t = eps_cd_t + eps_ca_t;

  return {
    fcm, h0, kh, betaRH,
    eps_cd0, beta_ds, eps_cd_t,
    eps_ca_inf, beta_as, eps_ca_t,
    eps_cs_t
  };
}

function validateInputs() {
  const fck = +document.getElementById('fck').value;
  const RH  = +document.getElementById('RH').value;
  const Ac  = +document.getElementById('Ac').value;
  const u   = +document.getElementById('u').value;
  const ts  = +document.getElementById('ts').value;
  const tEnd = +document.getElementById('tEnd').value;
  const stepDays = +document.getElementById('stepDays').value || 1;
  const cement = document.querySelector('input[name="cementClass"]:checked')?.value || 'N';

  const errors = [];
  if (!isFinite(fck) || fck < 8 || fck  > 100) errors.push('fck should be 8–100 MPa.');
  if (!isFinite(RH) || RH < 20 || RH > 100) errors.push('RH should be 20–100%.');
  if (!isFinite(Ac) || Ac <= 0) errors.push('Ac must be > 0.');
  if (!isFinite(u) || u <= 0) errors.push('u must be > 0.');
  if (!isFinite(ts) || ts < 0) errors.push('ts must be ≥ 0.');
  if (!isFinite(tEnd) || tEnd <= 0) errors.push('t must be > 0.');
  if (tEnd < ts) errors.push('t must be ≥ ts.');
  if (!isFinite(stepDays) || stepDays <= 0) errors.push('Time step must be > 0.');

  return {
    ok: errors.length === 0,
    errors,
    values: { fck, RH, Ac, u, ts, tEnd, stepDays, cement }
  };
}

function microstrain(x){ return x * 1e6; }
function fmtMicro(x){ return microstrain(x).toFixed(0) + ' με'; }
function fmtExp(x){ return x.toExponential(6); }
function fmtNum(x,n=3){ return Number(x).toFixed(n); }

function renderResults(atEnd) {
  const wrap = document.getElementById('results');
  const items = [
    { k: 'h₀ (mm)', v: atEnd.h0.toFixed(1) },
    { k: 'kₕ', v: atEnd.kh.toFixed(2) },
    { k: 'β_ds(t,ts)', v: atEnd.beta_ds.toFixed(3) },
    { k: 'ε_cd,0 (nominal drying)', v: `${fmtExp(atEnd.eps_cd0)}  (${fmtMicro(atEnd.eps_cd0)})` },
    { k: 'ε_cd(t) (drying at t)', v: `${fmtExp(atEnd.eps_cd_t)}  (${fmtMicro(atEnd.eps_cd_t)})` },
    { k: 'β_as(t)', v: atEnd.beta_as.toFixed(3) },
    { k: 'ε_ca,∞ (nominal autogenous)', v: `${fmtExp(atEnd.eps_ca_inf)}  (${fmtMicro(atEnd.eps_ca_inf)})` },
    { k: 'ε_ca(t) (autogenous at t)', v: `${fmtExp(atEnd.eps_ca_t)}  (${fmtMicro(atEnd.eps_ca_t)})` },
    { k: 'ε_cs(t) (TOTAL at t)', v: `<strong>${fmtExp(atEnd.eps_cs_t)}  (${fmtMicro(atEnd.eps_cs_t)})</strong>` },
  ];

  wrap.innerHTML = items.map(it => `
    <div class="metric">
      <div class="k">${it.k}</div>
      <div class="v">${it.v}</div>
    </div>
  `).join('');
}

function renderCalcDetails(params, atEnd, tEnd){
  const { fck, RH, Ac, u, ts, cement } = params;
  const c = getCementParams(cement);
  const lines = [];

  lines.push(`Input:`);
  lines.push(`  f_ck = ${fck} MPa,  RH = ${RH} %,  A_c = ${Ac} mm²,  u = ${u} mm,  t_s = ${ts} d,  t = ${tEnd} d,  class = ${cement}`);
  lines.push(`  f_cm = f_ck + 8 = ${fck} + 8 = ${atEnd.fcm} MPa`);
  lines.push(`  h_0 = 2 A_c / u = 2*${Ac}/${u} = ${fmtNum(atEnd.h0,3)} mm`);
  lines.push(`  Cement params: α_ds1 = ${c.ads1}, α_ds2 = ${c.ads2}`);
  lines.push(`\nHumidity factor (β_RH):`);
  lines.push(`  β_RH = 1.55 * (1 - (RH/100)^3) = 1.55*(1 - (${RH}/100)^3) = ${fmtNum(atEnd.betaRH,5)}`);
  lines.push(`\nNominal drying shrinkage (ε_cd,0):`);
  lines.push(`  ε_cd,0 = 0.85 * [220 + 110*α_ds1] * exp(-α_ds2*f_cm/10) * β_RH * 1e-6`);
  lines.push(`         = 0.85 * [220 + 110*${c.ads1}] * exp(-${c.ads2}*${atEnd.fcm}/10) * ${fmtNum(atEnd.betaRH,5)} * 1e-6`);
  lines.push(`         = ${fmtExp(atEnd.eps_cd0)}  (${fmtMicro(atEnd.eps_cd0)})`);
  lines.push(`\nDrying time function (β_ds):`);
  const td = Math.max(0, tEnd - ts);
  lines.push(`  t_d = max(0, t - t_s) = max(0, ${tEnd} - ${ts}) = ${td} d`);
  lines.push(`  β_ds = t_d / (t_d + 0.04*h_0^(3/2)) = ${td} / (${td} + 0.04*${fmtNum(atEnd.h0,3)}^(3/2)) = ${fmtNum(atEnd.beta_ds,6)}`);
  lines.push(`\nMember size factor (k_h):`);
  lines.push(`  k_h(h_0=${fmtNum(atEnd.h0,3)} mm) = ${fmtNum(atEnd.kh,2)} (piecewise)`);
  lines.push(`\nDrying shrinkage at t (ε_cd(t)):`);
  lines.push(`  ε_cd(t) = β_ds * k_h * ε_cd,0 = ${fmtNum(atEnd.beta_ds,6)} * ${fmtNum(atEnd.kh,2)} * ${fmtExp(atEnd.eps_cd0)} = ${fmtExp(atEnd.eps_cd_t)}  (${fmtMicro(atEnd.eps_cd_t)})`);
  lines.push(`\nAutogenous shrinkage:`);
  lines.push(`  β_as(t) = 1 - exp(-0.2*sqrt(t)) = 1 - exp(-0.2*sqrt(${tEnd})) = ${fmtNum(atEnd.beta_as,6)}`);
  const eps_ca_inf = atEnd.eps_ca_inf;
  lines.push(`  ε_ca,∞ = 2.5*(f_ck - 10)*1e-6 = 2.5*(${fck} - 10)*1e-6 = ${fmtExp(eps_ca_inf)}  (${fmtMicro(eps_ca_inf)})`);
  lines.push(`  ε_ca(t) = β_as(t) * ε_ca,∞ = ${fmtNum(atEnd.beta_as,6)} * ${fmtExp(eps_ca_inf)} = ${fmtExp(atEnd.eps_ca_t)}  (${fmtMicro(atEnd.eps_ca_t)})`);
  lines.push(`\nTotal shrinkage at t:`);
  lines.push(`  ε_cs(t) = ε_cd(t) + ε_ca(t) = ${fmtExp(atEnd.eps_cd_t)} + ${fmtExp(atEnd.eps_ca_t)} = ${fmtExp(atEnd.eps_cs_t)}  (${fmtMicro(atEnd.eps_cs_t)})`);

  document.getElementById('calcDetails').innerHTML =
    `<pre><code>${lines.join('\n')}</code></pre>`;

  const det = document.getElementById('calcDetailsWrap');
  if (!det.open) det.open = true;
}

function buildSeries(vals) {
  const { fck, RH, Ac, u, ts, tEnd, stepDays, cement } = vals;
  const params = { fck, RH, Ac, u, ts, cement };

  const labels = [];
  const drying = [];
  const autog  = [];
  const total  = [];

  const maxPoints = 2000;
  let step = Math.max(1, Math.floor(stepDays));
  const tentativePoints = Math.floor(tEnd / step) + 1;
  if (tentativePoints > maxPoints) { step = Math.ceil(tEnd / maxPoints); }

  for (let t = 0; t <= tEnd; t += step) {
    const r = computeAtAge(params, t);
    labels.push(t);
    drying.push(microstrain(r.eps_cd_t));
    autog.push(microstrain(r.eps_ca_t));
    total.push(microstrain(r.eps_cs_t));
  }

  const atEnd = computeAtAge(params, tEnd);
  renderResults(atEnd);
  renderCalcDetails(vals, atEnd, tEnd);

  return { labels, drying, autog, total };
}

function drawChart(series) {
  const ctx = document.getElementById('shrinkageChart');

  if (state.chart) {
    state.chart.data.labels = series.labels;
    state.chart.data.datasets[0].data = series.total;
    state.chart.data.datasets[1].data = series.drying;
    state.chart.data.datasets[2].data = series.autog;
    state.chart.update();
    return;
  }

  state.chart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: series.labels,
      datasets: [
        {
          label: 'Total ε_cs(t)',
          data: series.total,
          borderColor: '#2563eb',
          backgroundColor: 'rgba(37,99,235,.10)',
          borderWidth: 2,
          fill: true,
          tension: 0.25,
        },
        {
          label: 'Drying ε_cd(t)',
          data: series.drying,
          borderColor: '#0ea5e9',
          backgroundColor: 'rgba(14,165,233,.10)',
          borderWidth: 2,
          fill: false,
          tension: 0.25,
        },
        {
          label: 'Autogenous ε_ca(t)',
          data: series.autog,
          borderColor: '#10b981',
          backgroundColor: 'rgba(16,185,129,.10)',
          borderWidth: 2,
          fill: false,
          tension: 0.25,
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'nearest', intersect: false },
      plugins: {
        legend: { position: 'top' },
        tooltip: {
          callbacks: {
            label: (ctx) => `${ctx.dataset.label}: ${ctx.parsed.y.toFixed(0)} με`
          }
        }
      },
      scales: {
        x: {
          title: { display: true, text: 'Age t (days)' },
          grid: { color: 'rgba(0,0,0,.06)' }
        },
        y: {
          title: { display: true, text: 'Strain (microstrain, με)' },
          grid: { color: 'rgba(0,0,0,.06)' }
        }
      }
    }
  });
}

function downloadCSV(series) {
  const rows = [['t_days','eps_total_micro','eps_drying_micro','eps_autogenous_micro']];
  for (let i = 0; i < series.labels.length; i++) {
    rows.push([series.labels[i], series.total[i], series.drying[i], series.autog[i]]);
  }
  const csv = rows.map(r => r.join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = 'ec2_shrinkage.csv';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

document.getElementById('btnCalc').addEventListener('click', () => {
  const { ok, errors, values } = validateInputs();

  if (!ok) {
    showFormErrors(errors);

    // Optional usability: scroll errors into view
    document.getElementById('formErrors')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    return;
  }

  clearFormErrors();
  const series = buildSeries(values);
  drawChart(series);
  document.getElementById('btnCSV').onclick = () => downloadCSV(series);
});

document.getElementById('btnReset').addEventListener('click', () => {
  clearFormErrors();

  document.getElementById('results').innerHTML =
    '<div class="placeholder">Enter inputs and click <em>Compute</em>.</div>';
  document.getElementById('calcDetails').innerHTML = '';
  document.getElementById('calcDetailsWrap').open = false;
  if (state.chart) { state.chart.destroy(); state.chart = null; }
});

// Clear inline errors as soon as the user edits any input
document.getElementById('inputForm').addEventListener('input', () => {
  clearFormErrors();
});
