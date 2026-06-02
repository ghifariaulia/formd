var apiUrl = (document.documentElement.dataset.apiUrl || '').replace(/\/+$/, '');
var fmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
    var intFmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
    var allActivities = [];
    var activityLookup = {};
    var chartState = null;
    var page = 0;
    var pageSize = 8;
    var activityFilters = { search: '', type: 'all', range: 'all' };
    function text(id, value) { document.getElementById(id).textContent = value; }
    function attr(value) {
      return String(value == null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    }
    function html(value) {
      return String(value == null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    }
    function paceLabel(value) {
      var pace = Number(value);
      if (!Number.isFinite(pace) || pace <= 0) return '--';
      var totalSeconds = Math.round(pace * 60);
      var minutes = Math.floor(totalSeconds / 60);
      var seconds = String(totalSeconds % 60).padStart(2, '0');
      return minutes + ':' + seconds + '/km';
    }
    function pathFor(points, key, min, max, width, height, pad, totalSlots) {
      if (!points.length) return '';
      var span = max - min || 1;
      return points.map(function (point, index) {
        var xIndex = point.xIndex == null ? index : point.xIndex;
        var x = pad + (xIndex / Math.max(totalSlots == null ? points.length - 1 : totalSlots, 1)) * (width - pad * 2);
        var y = height - pad - ((point[key] - min) / span) * (height - pad * 2);
        return (index === 0 ? 'M' : 'L') + x.toFixed(1) + ' ' + y.toFixed(1);
      }).join(' ');
    }
    function addDays(date, days) {
      var next = new Date(date + 'T00:00:00');
      next.setDate(next.getDate() + days);
      return Number.isFinite(next.getTime()) ? next.toISOString().slice(0, 10) : '';
    }
    function projectedMetric(key, lookback, current, elapsedDays, projectionDays) {
      var currentValue = Number((current || lookback[lookback.length - 1] || {})[key]);
      var firstValue = Number((lookback[0] || {})[key]);
      var lastValue = Number((lookback[lookback.length - 1] || {})[key]);
      if (!Number.isFinite(currentValue) || !Number.isFinite(firstValue) || !Number.isFinite(lastValue)) return null;
      var dailyChange = lookback.length > 1 ? (lastValue - firstValue) / elapsedDays : 0;
      var projected = currentValue + dailyChange * projectionDays;
      return { value: projected, delta: projected - currentValue };
    }
    function localFitnessProjection(trend, current) {
      var usable = Array.isArray(trend) ? trend.filter(function (p) {
        return p && (Number.isFinite(Number(p.ctl)) || Number.isFinite(Number(p.atl)) || Number.isFinite(Number(p.form)));
      }) : [];
      if (!usable.length) return null;
      var lookback = usable.slice(-14);
      var first = lookback[0];
      var last = lookback[lookback.length - 1];
      var elapsedDays = first && last ? daysBetween(first.date, last.date) : Math.max(1, lookback.length - 1);
      var projectionDays = 14;
      var ctl = projectedMetric('ctl', lookback, current, elapsedDays, projectionDays);
      var atl = projectedMetric('atl', lookback, current, elapsedDays, projectionDays);
      var form = projectedMetric('form', lookback, current, elapsedDays, projectionDays);
      if (!ctl && !atl && !form) return null;
      return {
        days: projectionDays,
        date: addDays(last.date, projectionDays),
        ctl: ctl ? ctl.value : null,
        atl: atl ? atl.value : null,
        form: form ? form.value : null,
        delta: ctl ? ctl.delta : null
      };
    }
    function upstreamProjectionPoints(fitness, lastPoint) {
      var projection = fitness && Array.isArray(fitness.projection) ? fitness.projection : [];
      if (!projection.length || !lastPoint || !lastPoint.date) return [];
      return projection.filter(function (p) {
        return p && p.date && (Number.isFinite(Number(p.ctl)) || Number.isFinite(Number(p.atl)) || Number.isFinite(Number(p.form)));
      }).map(function (p) {
        return {
          date: p.date,
          ctl: Number.isFinite(Number(p.ctl)) ? Number(p.ctl) : null,
          atl: Number.isFinite(Number(p.atl)) ? Number(p.atl) : null,
          form: Number.isFinite(Number(p.form)) ? Number(p.form) : null,
          projected: true,
          source: 'intervals',
          xIndex: lastPoint.xIndex + daysBetween(lastPoint.date, p.date)
        };
      }).filter(function (p) {
        return Number.isFinite(Number(p.xIndex)) && p.xIndex > lastPoint.xIndex;
      });
    }
    function fallbackProjectionPoints(fitness, lastPoint) {
      var projection = Array.isArray(fitness) ? null : localFitnessProjection(fitness.trend, fitness.current);
      if (!projection || !lastPoint) return [];
      return [{
        date: projection.date,
        ctl: projection.ctl,
        atl: projection.atl,
        form: projection.form,
        projected: true,
        source: 'local',
        xIndex: lastPoint.xIndex + projection.days
      }];
    }
    function projectionSummary(fitness, current) {
      var upstream = Array.isArray(fitness.projection) ? fitness.projection.filter(function (p) {
        return p && Number.isFinite(Number(p.ctl));
      }) : [];
      if (upstream.length && current && current.date) {
        var last = upstream[upstream.length - 1];
        return {
          days: daysBetween(current.date, last.date),
          date: last.date,
          ctl: Number(last.ctl),
          delta: Number(last.ctl) - Number(current.ctl),
          source: 'intervals'
        };
      }
      var local = localFitnessProjection(fitness.trend, current);
      return local ? { days: local.days, date: local.date, ctl: local.ctl, delta: local.delta, source: 'local' } : null;
    }
    function drawChart(fitness) {
      var svg = document.getElementById('fitness-chart');
      var width = 900, height = 320, pad = 34;
      var points = Array.isArray(fitness) ? fitness : fitness.trend;
      var usable = points.filter(function (p) { return p.ctl || p.atl || p.form; }).slice(-70);
      if (!usable.length) {
        svg.innerHTML = '<text x="34" y="170" fill="#737373" font-family="JetBrains Mono">NO FITNESS DATA</text>';
        return;
      }
      usable.forEach(function (p, index) { p.xIndex = index; });
      var lastPoint = usable[usable.length - 1];
      var projectionPoints = Array.isArray(fitness) ? [] : upstreamProjectionPoints(fitness, lastPoint);
      if (!projectionPoints.length) projectionPoints = Array.isArray(fitness) ? [] : fallbackProjectionPoints(fitness, lastPoint);
      var projectedPoint = projectionPoints[projectionPoints.length - 1] || null;
      var totalSlots = Math.max.apply(null, [Math.max(usable.length - 1, 1)].concat(projectionPoints.map(function (p) { return p.xIndex; })));
      var projectedLine = projectedPoint ? ['ctl', 'atl', 'form'].reduce(function (lines, key) {
        var points = projectionPoints.filter(function (p) {
          return Number.isFinite(Number(p[key]));
        });
        if (Number.isFinite(Number(lastPoint[key])) && points.length) {
          lines[key] = [{ ctl: Number(lastPoint.ctl), atl: Number(lastPoint.atl), form: Number(lastPoint.form), xIndex: usable.length - 1 }].concat(points);
        }
        return lines;
      }, {}) : {};
      var values = usable.flatMap(function (p) { return [p.ctl, p.atl, p.form]; }).filter(function (value) {
        return Number.isFinite(Number(value));
      });
      if (projectedPoint) values.push(projectedPoint.ctl, projectedPoint.atl, projectedPoint.form);
      values = values.filter(function (value) { return Number.isFinite(Number(value)); });
      var min = Math.min.apply(null, values);
      var max = Math.max.apply(null, values);
      chartState = { points: usable, projectionPoints: projectionPoints, projectedPoint: projectedPoint, min: min, max: max, width: width, height: height, pad: pad, totalSlots: totalSlots };
      var grid = [0, 1, 2, 3].map(function (i) {
        var y = pad + i * ((height - pad * 2) / 3);
        return '<line class="grid-line" x1="' + pad + '" y1="' + y + '" x2="' + (width - pad) + '" y2="' + y + '"></line>';
      }).join('');
      svg.innerHTML = grid +
        '<path class="ctl" d="' + pathFor(usable, 'ctl', min, max, width, height, pad, totalSlots) + '" fill="none" stroke="#FAFAFA" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"></path>' +
        '<path class="atl" d="' + pathFor(usable, 'atl', min, max, width, height, pad, totalSlots) + '" fill="none" stroke="#FF3D00" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"></path>' +
        '<path class="form" d="' + pathFor(usable, 'form', min, max, width, height, pad, totalSlots) + '" fill="none" stroke="#737373" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"></path>' +
        (projectedLine.ctl ? '<path class="projected projected-ctl" d="' + pathFor(projectedLine.ctl, 'ctl', min, max, width, height, pad, totalSlots) + '" fill="none" stroke="#FAFAFA" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="8 8"></path><circle cx="' + (width - pad) + '" cy="' + yForValue(projectedPoint.ctl, min, max, width, height, pad).toFixed(1) + '" r="5" fill="#FAFAFA"></circle>' : '') +
        (projectedLine.atl ? '<path class="projected projected-atl" d="' + pathFor(projectedLine.atl, 'atl', min, max, width, height, pad, totalSlots) + '" fill="none" stroke="#FF3D00" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="8 8"></path><circle cx="' + (width - pad) + '" cy="' + yForValue(projectedPoint.atl, min, max, width, height, pad).toFixed(1) + '" r="5" fill="#FF3D00"></circle>' : '') +
        (projectedLine.form ? '<path class="projected projected-form" d="' + pathFor(projectedLine.form, 'form', min, max, width, height, pad, totalSlots) + '" fill="none" stroke="#737373" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="8 8"></path><circle cx="' + (width - pad) + '" cy="' + yForValue(projectedPoint.form, min, max, width, height, pad).toFixed(1) + '" r="5" fill="#737373"></circle>' : '') +
        '<g id="chart-hover" style="display:none"><line id="hover-line" y1="' + pad + '" y2="' + (height - pad) + '" stroke="#FF3D00" stroke-width="1"></line><circle id="hover-ctl" r="5" fill="#FAFAFA"></circle><circle id="hover-atl" r="5" fill="#FF3D00"></circle><circle id="hover-form" r="5" fill="#737373"></circle><g id="chart-tooltip"><rect id="chart-tooltip-bg" x="0" y="0" width="214" height="76" rx="6" fill="#101010" stroke="rgba(250,250,250,.18)"></rect><text id="chart-tooltip-date" x="12" y="22" fill="#FAFAFA" font-family="JetBrains Mono" font-size="12"></text><text id="chart-tooltip-line-1" x="12" y="44" fill="#FAFAFA" font-family="JetBrains Mono" font-size="12"></text><text id="chart-tooltip-line-2" x="12" y="64" fill="#A3A3A3" font-family="JetBrains Mono" font-size="12"></text></g></g>' +
        '<rect x="' + pad + '" y="' + pad + '" width="' + (width - pad * 2) + '" height="' + (height - pad * 2) + '" fill="transparent" id="chart-hit"></rect>' +
        '<text x="' + pad + '" y="' + (height - 8) + '" fill="#737373" font-family="JetBrains Mono" font-size="12">' + usable[0].date + '</text>' +
        '<text x="' + (width - pad) + '" y="' + (height - 8) + '" fill="#737373" font-family="JetBrains Mono" font-size="12" text-anchor="end">' + (projectedPoint ? projectedPoint.date : usable[usable.length - 1].date) + '</text>';
    }
    function yForValue(value, min, max, width, height, pad) {
      var span = max - min || 1;
      return height - pad - ((value - min) / span) * (height - pad * 2);
    }
    function yFor(value) {
      var span = chartState.max - chartState.min || 1;
      return chartState.height - chartState.pad - ((value - chartState.min) / span) * (chartState.height - chartState.pad * 2);
    }
    function xForSlot(slot) {
      return chartState.pad + (slot / Math.max(chartState.totalSlots || chartState.points.length - 1, 1)) * (chartState.width - chartState.pad * 2);
    }
    function setTooltip(point, px, py) {
      var tooltip = document.getElementById('chart-tooltip');
      var x = Math.min(chartState.width - chartState.pad - 214, Math.max(chartState.pad, px + 14));
      var y = Math.max(chartState.pad, Math.min(chartState.height - chartState.pad - 76, py - 88));
      tooltip.setAttribute('transform', 'translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ')');
      document.getElementById('chart-tooltip-date').textContent = point.date;
      if (point.projected) {
        document.getElementById('chart-tooltip-line-1').textContent = (point.source === 'intervals' ? 'Intervals' : 'Trend') + ' CTL ' + fmt.format(point.ctl) + ' / ATL ' + fmt.format(point.atl);
        document.getElementById('chart-tooltip-line-2').textContent = 'Projected form ' + fmt.format(point.form);
      } else {
        document.getElementById('chart-tooltip-line-1').textContent = 'CTL ' + fmt.format(point.ctl) + ' / ATL ' + fmt.format(point.atl);
        document.getElementById('chart-tooltip-line-2').textContent = 'Form ' + fmt.format(point.form);
      }
    }
    function updateChartHover(event) {
      if (!chartState || !chartState.points.length) return;
      var svg = document.getElementById('fitness-chart');
      var rect = svg.getBoundingClientRect();
      var x = ((event.clientX - rect.left) / rect.width) * chartState.width;
      var ratio = (x - chartState.pad) / (chartState.width - chartState.pad * 2);
      var slot = Math.max(0, Math.min(chartState.totalSlots || chartState.points.length - 1, Math.round(ratio * (chartState.totalSlots || chartState.points.length - 1))));
      var lastHistoricalSlot = chartState.points.length - 1;
      var isProjected = chartState.projectedPoint && slot > lastHistoricalSlot;
      var index = Math.max(0, Math.min(lastHistoricalSlot, Math.round(slot)));
      var p = isProjected
        ? chartState.projectionPoints.reduce(function (closest, point) {
          return Math.abs(point.xIndex - slot) < Math.abs(closest.xIndex - slot) ? point : closest;
        }, chartState.projectionPoints[0])
        : chartState.points[index];
      var px = isProjected ? xForSlot(p.xIndex) : xForSlot(index);
      var tooltipValue = Number.isFinite(Number(p.ctl)) ? p.ctl : (Number.isFinite(Number(p.atl)) ? p.atl : p.form);
      var tooltipY = yFor(tooltipValue);
      document.getElementById('chart-hover').style.display = 'block';
      document.getElementById('hover-line').setAttribute('x1', px);
      document.getElementById('hover-line').setAttribute('x2', px);
      [['hover-ctl', p.ctl], ['hover-atl', p.atl], ['hover-form', p.form]].forEach(function (item) {
        var node = document.getElementById(item[0]);
        node.style.display = Number.isFinite(Number(item[1])) ? 'block' : 'none';
        if (!Number.isFinite(Number(item[1]))) return;
        node.setAttribute('cx', px);
        node.setAttribute('cy', yFor(item[1]));
      });
      setTooltip(p, px, tooltipY);
      text('chart-readout', p.projected
        ? p.date + ' - Intervals projection CTL ' + fmt.format(p.ctl) + ' / ATL ' + fmt.format(p.atl) + ' / Form ' + fmt.format(p.form)
        : p.date + ' - CTL ' + fmt.format(p.ctl) + ' / ATL ' + fmt.format(p.atl) + ' / Form ' + fmt.format(p.form));
    }
    function clearChartHover() {
      var hover = document.getElementById('chart-hover');
      if (hover) hover.style.display = 'none';
      text('chart-readout', 'Hover the curve for CTL, ATL, and form.');
    }
    function daysBetween(start, end) {
      var startDate = new Date(start + 'T00:00:00');
      var endDate = new Date(end + 'T00:00:00');
      var ms = endDate.getTime() - startDate.getTime();
      return Number.isFinite(ms) ? Math.max(1, Math.round(ms / 86400000)) : 1;
    }
    function renderFitnessProjection(fitness) {
      var trend = Array.isArray(fitness.trend) ? fitness.trend.filter(function (p) {
        return p && Number.isFinite(Number(p.ctl));
      }) : [];
      var current = fitness.current || trend[trend.length - 1] || {};
      var currentCtl = Number(current.ctl);
      if (!trend.length || !Number.isFinite(currentCtl)) {
        text('fitness-now', '--');
        text('fitness-projection', '--');
        text('fitness-projection-date', '14d');
        text('fitness-projection-note', 'Waiting for fitness curve.');
        document.getElementById('fitness-projection-bar').style.width = '0';
        return;
      }
      var projection = projectionSummary(fitness, current);
      if (!projection || !Number.isFinite(Number(projection.ctl))) {
        text('fitness-now', '--');
        text('fitness-projection', '--');
        text('fitness-projection-date', '14d');
        text('fitness-projection-note', 'Waiting for fitness curve.');
        document.getElementById('fitness-projection-bar').style.width = '0';
        return;
      }
      var projectionDays = projection.days;
      var projectedCtl = projection.ctl;
      var delta = projection.delta;
      var barMax = Math.max(20, currentCtl, projectedCtl);
      var width = Math.max(4, Math.min(100, (projectedCtl / barMax) * 100));
      text('fitness-now', fmt.format(currentCtl));
      text('fitness-projection', fmt.format(projectedCtl));
      text('fitness-projection-date', '+' + projectionDays + 'd');
      text('fitness-projection-note', (delta >= 0 ? '+' : '') + fmt.format(delta) + ' CTL from ' + (projection.source === 'intervals' ? 'intervals.icu projection.' : 'recent trend fallback.'));
      document.getElementById('fitness-projection-bar').style.width = width.toFixed(1) + '%';
    }
    async function getJson(path) {
      var res = await fetch(apiUrl + path);
      if (!res.ok) throw new Error(path + ' returned ' + res.status);
      return res.json();
    }
    function rememberActivity(activity) {
      if (activity && activity.id != null) activityLookup[String(activity.id)] = activity;
    }
    function activityDateValue(activity) {
      var value = new Date((activity.date || '') + 'T00:00:00').getTime();
      return Number.isFinite(value) ? value : null;
    }
    function filteredActivities() {
      var search = activityFilters.search.trim().toLowerCase();
      var type = activityFilters.type;
      var rangeDays = activityFilters.range === 'all' ? null : Number(activityFilters.range);
      var newest = allActivities.reduce(function (latest, activity) {
        var value = activityDateValue(activity);
        return value == null ? latest : Math.max(latest, value);
      }, 0);
      var cutoff = rangeDays && newest ? newest - ((rangeDays - 1) * 86400000) : null;
      return allActivities.filter(function (activity) {
        var name = String(activity.name || '').toLowerCase();
        var sport = String(activity.type || '').toLowerCase();
        var date = String(activity.date || '').toLowerCase();
        var matchesSearch = !search || name.includes(search) || sport.includes(search) || date.includes(search);
        var matchesType = type === 'all' || sport === type;
        var value = activityDateValue(activity);
        var matchesRange = !cutoff || (value != null && value >= cutoff);
        return matchesSearch && matchesType && matchesRange;
      });
    }
    function renderActivityFilters() {
      var select = document.getElementById('activity-type-filter');
      var types = Array.from(new Set(allActivities.map(function (activity) {
        return String(activity.type || '').trim();
      }).filter(Boolean))).sort(function (a, b) { return a.localeCompare(b); });
      select.innerHTML = '<option value="all">All sports</option>' + types.map(function (type) {
        return '<option value="' + attr(type.toLowerCase()) + '">' + html(type) + '</option>';
      }).join('');
      select.value = types.some(function (type) { return type.toLowerCase() === activityFilters.type; }) ? activityFilters.type : 'all';
      activityFilters.type = select.value;
      document.getElementById('activity-search').value = activityFilters.search;
      document.getElementById('activity-range-filter').value = activityFilters.range;
    }
    function renderActivities() {
      var root = document.getElementById('activities');
      var activities = filteredActivities();
      var totalPages = Math.max(1, Math.ceil(activities.length / pageSize));
      page = Math.max(0, Math.min(page, totalPages - 1));
      var items = activities.slice(page * pageSize, page * pageSize + pageSize);
      text('page-label', activities.length ? (page + 1) + ' / ' + totalPages + ' · ' + activities.length : '0 / 0');
      document.getElementById('prev-page').disabled = page === 0;
      document.getElementById('next-page').disabled = page >= totalPages - 1;
      root.innerHTML = items.map(function (a) {
        rememberActivity(a);
        var pace = paceLabel(a.pace_min_km);
        return '<button class="activity-card" type="button" data-activity-id="' + attr(a.id) + '"><div class="activity-main"><strong>' + html(a.name) + '</strong><span>' + html(a.date) + ' - ' + html(a.type) + '</span></div><div class="activity-metric"><b>' + fmt.format(a.distance_km) + '</b>km</div><div class="activity-metric"><b>' + pace + '</b>pace</div><div class="activity-metric"><b>' + (a.avg_hr ? Math.round(a.avg_hr) : '--') + '</b>bpm</div></button>';
      }).join('') || '<p class="empty">No activities match filters</p>';
    }
    function renderRecords(data) {
      var root = document.getElementById('records');
      root.innerHTML = (data.records || []).map(function (r) {
        var a = r.activity;
        if (!a) return '<article class="record-card"><div class="record-top"><span>' + html(r.label) + '</span><strong>--</strong></div></article>';
        rememberActivity(a);
        return '<button class="record-card" type="button" data-activity-id="' + attr(a.id) + '"><div class="record-top"><span>' + html(r.label) + '</span><strong>' + html(a.name) + '</strong><small>' + html(a.date) + ' - ' + html(a.type) + '</small></div><div class="record-metrics"><div class="record-metric"><b>' + fmt.format(a.distance_km) + ' km</b><small>Distance</small></div><div class="record-metric"><b>' + fmt.format(a.elevation_m || 0) + ' m</b><small>Elevation</small></div><div class="record-metric"><b>' + fmt.format(a.load || 0) + '</b><small>Load</small></div></div></button>';
      }).join('') || '<p class="empty">No records found</p>';
    }
    function detail(label, value) {
      return '<div class="detail"><b>' + html(value) + '</b><span>' + html(label) + '</span></div>';
    }
    function decodePolyline(str) {
      var index = 0, lat = 0, lng = 0, coordinates = [];
      while (index < str.length) {
        var result = 0, shift = 0, b;
        do { b = str.charCodeAt(index++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
        lat += (result & 1) ? ~(result >> 1) : (result >> 1);
        result = 0; shift = 0;
        do { b = str.charCodeAt(index++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
        lng += (result & 1) ? ~(result >> 1) : (result >> 1);
        coordinates.push([lat * 1e-5, lng * 1e-5]);
      }
      return coordinates;
    }
    function normalizeRoutePoints(points) {
      if (!Array.isArray(points)) return [];
      return points.map(function (p) {
        var lat;
        var lng;
        if (Array.isArray(p) && p.length >= 2) {
          var first = Number(p[0]);
          var second = Number(p[1]);
          if (Math.abs(first) <= 90 && Math.abs(second) <= 180) {
            lat = first;
            lng = second;
          } else if (Math.abs(second) <= 90 && Math.abs(first) <= 180) {
            lat = second;
            lng = first;
          }
        } else if (p && typeof p === 'object') {
          lat = Number(p.lat ?? p.latitude);
          lng = Number(p.lng ?? p.lon ?? p.longitude);
        }
        if (Number.isFinite(lat) && Number.isFinite(lng)) return [lat, lng];
        return null;
      }).filter(function (p) { return p && Number.isFinite(p[0]) && Number.isFinite(p[1]); });
    }
    function routeSvg(polyline, rawPoints) {
      try {
        var points = polyline ? decodePolyline(polyline) : normalizeRoutePoints(rawPoints);
        if (points.length < 2) return '';
        var minLat = Math.min.apply(null, points.map(function (p) { return p[0]; }));
        var maxLat = Math.max.apply(null, points.map(function (p) { return p[0]; }));
        var minLng = Math.min.apply(null, points.map(function (p) { return p[1]; }));
        var maxLng = Math.max.apply(null, points.map(function (p) { return p[1]; }));
        var width = 900, height = 260, pad = 22;
        var latSpan = maxLat - minLat || 1;
        var lngSpan = maxLng - minLng || 1;
        var d = points.map(function (p, index) {
          var x = pad + ((p[1] - minLng) / lngSpan) * (width - pad * 2);
          var y = height - pad - ((p[0] - minLat) / latSpan) * (height - pad * 2);
          return (index ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
        }).join(' ');
        var start = d.match(/^M([^L]+)/)[1].trim().split(' ');
        var endPoint = points[points.length - 1];
        var endX = pad + ((endPoint[1] - minLng) / lngSpan) * (width - pad * 2);
        var endY = height - pad - ((endPoint[0] - minLat) / latSpan) * (height - pad * 2);
        return '<svg viewBox="0 0 ' + width + ' ' + height + '" aria-label="GPS route preview"><path d="' + d + '"></path><circle cx="' + start[0] + '" cy="' + start[1] + '" r="5"></circle><circle class="end" cx="' + endX.toFixed(1) + '" cy="' + endY.toFixed(1) + '" r="5"></circle></svg>';
      } catch (_) {
        return '';
      }
    }
    function routePoints(polyline, rawPoints) {
      try {
        var points = polyline ? decodePolyline(polyline) : normalizeRoutePoints(rawPoints);
        return points.filter(function (p) {
          return Number.isFinite(p[0]) && Number.isFinite(p[1]);
        });
      } catch (_) {
        return [];
      }
    }
    function boundsFromObject(value) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
      var south = Number(value.south ?? value.min_lat ?? value.minLat ?? value.minLatitude);
      var north = Number(value.north ?? value.max_lat ?? value.maxLat ?? value.maxLatitude);
      var west = Number(value.west ?? value.min_lng ?? value.minLng ?? value.min_lon ?? value.minLon ?? value.minLongitude);
      var east = Number(value.east ?? value.max_lng ?? value.maxLng ?? value.max_lon ?? value.maxLon ?? value.maxLongitude);
      if ([south, north, west, east].every(Number.isFinite)) {
        return [[south, west], [north, east]];
      }
      var sw = normalizeRoutePoints([value.southwest ?? value.southWest ?? value.sw]);
      var ne = normalizeRoutePoints([value.northeast ?? value.northEast ?? value.ne]);
      return sw.length && ne.length ? [sw[0], ne[0]] : null;
    }
    function boundsFromValue(value) {
      if (Array.isArray(value) && value.length === 4 && value.every(function (item) { return Number.isFinite(Number(item)); })) {
        var a = value.map(Number);
        if (Math.abs(a[0]) > 90 && Math.abs(a[1]) <= 90) {
          return [[a[1], a[0]], [a[3], a[2]]];
        }
        return [[a[0], a[1]], [a[2], a[3]]];
      }
      return boundsFromObject(value) || normalizeRoutePoints(value);
    }
    function gpsBounds(gps, points) {
      var bounds = boundsFromValue(gps.bounds);
      var source = bounds.length >= 2 ? bounds : points;
      var south = Math.min.apply(null, source.map(function (p) { return p[0]; }));
      var north = Math.max.apply(null, source.map(function (p) { return p[0]; }));
      var west = Math.min.apply(null, source.map(function (p) { return p[1]; }));
      var east = Math.max.apply(null, source.map(function (p) { return p[1]; }));
      var latPad = Math.max((north - south) * .22, .0008);
      var lngPad = Math.max((east - west) * .22, .0008);
      return {
        south: Math.max(-85, south - latPad),
        north: Math.min(85, north + latPad),
        west: Math.max(-180, west - lngPad),
        east: Math.min(180, east + lngPad),
        center: [(south + north) / 2, (west + east) / 2]
      };
    }
    function osmEmbedUrl(bounds) {
      return 'https://www.openstreetmap.org/export/embed.html?bbox=' +
        encodeURIComponent(bounds.west.toFixed(6) + ',' + bounds.south.toFixed(6) + ',' + bounds.east.toFixed(6) + ',' + bounds.north.toFixed(6)) +
        '&layer=mapnik&marker=' + bounds.center[0].toFixed(6) + ',' + bounds.center[1].toFixed(6);
    }
    function mercatorY(lat) {
      var radians = lat * Math.PI / 180;
      return Math.log(Math.tan(Math.PI / 4 + radians / 2));
    }
    function clamp(value, min, max) {
      return Math.min(max, Math.max(min, value));
    }
    function worldPixel(point, zoom) {
      var tileSize = 256;
      var scale = tileSize * Math.pow(2, zoom);
      var lat = clamp(point[0], -85.05112878, 85.05112878);
      var sin = Math.sin(lat * Math.PI / 180);
      return [
        ((point[1] + 180) / 360) * scale,
        (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale
      ];
    }
    function routeZoom(bounds, width, height) {
      var nw = [bounds.north, bounds.west];
      var se = [bounds.south, bounds.east];
      for (var zoom = 18; zoom >= 1; zoom--) {
        var a = worldPixel(nw, zoom);
        var b = worldPixel(se, zoom);
        if (Math.abs(b[0] - a[0]) <= width && Math.abs(b[1] - a[1]) <= height) return zoom;
      }
      return 1;
    }
    function osmTileUrl(x, y, zoom) {
      var count = Math.pow(2, zoom);
      var wrappedX = ((x % count) + count) % count;
      return 'https://tile.openstreetmap.org/' + zoom + '/' + wrappedX + '/' + y + '.png';
    }
    function routeStat(label, value) {
      return '<span><b>' + html(value) + '</b>' + html(label) + '</span>';
    }
    function routeMapStats(activity) {
      if (!activity) return '';
      return '<div class="route-map-stats">' +
        routeStat('Distance', fmt.format(activity.distance_km || 0) + ' km') +
        routeStat('Elev', fmt.format(activity.elevation_m || 0) + ' m') +
        routeStat('Time', fmt.format(activity.duration_min || 0) + ' min') +
        '</div>';
    }
    function osmRouteMap(points, bounds, activity) {
      var width = 900;
      var height = 420;
      var zoom = routeZoom(bounds, width, height);
      var center = worldPixel(bounds.center, zoom);
      var left = center[0] - width / 2;
      var top = center[1] - height / 2;
      var firstTileX = Math.floor(left / 256);
      var lastTileX = Math.floor((left + width) / 256);
      var firstTileY = Math.max(0, Math.floor(top / 256));
      var lastTileY = Math.min(Math.pow(2, zoom) - 1, Math.floor((top + height) / 256));
      var tiles = [];
      for (var tileY = firstTileY; tileY <= lastTileY; tileY++) {
        for (var tileX = firstTileX; tileX <= lastTileX; tileX++) {
          tiles.push('<image href="' + attr(osmTileUrl(tileX, tileY, zoom)) + '" x="' +
            ((tileX * 256) - left).toFixed(1) + '" y="' + ((tileY * 256) - top).toFixed(1) +
            '" width="256" height="256"></image>');
        }
      }
      var projected = points.map(function (p) {
        var pixel = worldPixel(p, zoom);
        return [pixel[0] - left, pixel[1] - top];
      });
      var d = projected.map(function (p, index) {
        return (index ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1);
      }).join(' ');
      var start = projected[0];
      var end = projected[projected.length - 1];
      return '<svg class="route-map" viewBox="0 0 ' + width + ' ' + height + '" aria-label="GPS route map">' +
        tiles.join('') +
        '<path class="route-halo" d="' + d + '"></path>' +
        '<path class="route-line" d="' + d + '"></path>' +
        '<circle class="start" cx="' + start[0].toFixed(1) + '" cy="' + start[1].toFixed(1) + '" r="7"></circle>' +
        '<circle class="end" cx="' + end[0].toFixed(1) + '" cy="' + end[1].toFixed(1) + '" r="7"></circle>' +
        '</svg>' + routeMapStats(activity) + '<a class="route-attribution" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a>';
    }
    function resetRouteMap(message) {
      var container = document.getElementById('modal-route');
      container.className = 'route-preview';
      container.removeAttribute('tabindex');
      container.innerHTML = message || '';
    }
    function renderRouteMap(gps, hasGps, activity) {
      var points = routePoints(gps.polyline, gps.points);
      if (points.length < 2) {
        resetRouteMap(points.length < 2 && hasGps ? 'GPS coordinates available' : 'No GPS map data returned by activity detail API');
        return;
      }
      var bounds = gpsBounds(gps, points);
      var container = document.getElementById('modal-route');
      container.className = 'route-preview';
      container.innerHTML = osmRouteMap(points, bounds, activity);
    }
    async function openActivity(id) {
      var cached = activityLookup[String(id)];
      if (cached) {
        text('modal-type', cached.type || 'Activity');
        text('modal-title', cached.name || 'Loading activity');
        text('modal-date', 'Loading full activity detail...');
        resetRouteMap('Loading GPS route...');
        document.getElementById('modal-details').innerHTML = '';
        document.getElementById('activity-modal').classList.add('open');
      }
      var a = cached;
      try {
        var detailActivity = await getJson('/activities/' + encodeURIComponent(id));
        a = Object.assign({}, cached || {}, detailActivity);
        rememberActivity(a);
      } catch (error) {
        if (!a) {
          text('modal-type', 'Activity');
          text('modal-title', 'Could not load activity');
          text('modal-date', error.message);
          resetRouteMap('No activity detail available');
          document.getElementById('modal-details').innerHTML = '';
          document.getElementById('activity-modal').classList.add('open');
          return;
        }
      }
      if (!a) return;
      text('modal-type', a.type || 'Activity');
      text('modal-title', a.name || 'Activity');
      text('modal-date', (a.date || '--') + ' - intervals.icu activity ' + (a.id || '--'));
      document.getElementById('modal-details').innerHTML =
        detail('Distance', fmt.format(a.distance_km || 0) + ' km') +
        detail('Duration', fmt.format(a.duration_min || 0) + ' min') +
        detail('Pace', paceLabel(a.pace_min_km)) +
        detail('Avg HR', a.avg_hr ? Math.round(a.avg_hr) + ' bpm' : '--') +
        detail('Max HR', a.max_hr ? Math.round(a.max_hr) + ' bpm' : '--') +
        detail('Elevation', fmt.format(a.elevation_m || 0) + ' m') +
        detail('Load', fmt.format(a.load || 0)) +
        detail('Calories', fmt.format(a.calories || 0)) +
        detail('Sport', a.type || '--');
      var gps = a.gps || {};
      renderRouteMap(gps, a.has_gps, a);
      document.getElementById('activity-modal').classList.add('open');
    }
    function closeActivity() {
      document.getElementById('activity-modal').classList.remove('open');
      resetRouteMap('');
    }
    async function loadDashboard() {
      text('status', 'Loading intervals.icu data...');
      try {
        var results = await Promise.all([
          getJson('/readiness'),
          getJson('/fitness-curve'),
          getJson('/records'),
          getJson('/activities?count=40')
        ]);
        var readiness = results[0], fitness = results[1], records = results[2], activities = results[3];
        text('readiness-score', readiness.score);
        text('readiness-label', readiness.label + ' readiness');
        text('ctl', fmt.format(fitness.current.ctl));
        text('atl', fmt.format(fitness.current.atl));
        text('form', fmt.format(fitness.current.form));
        text('weekly-distance', fmt.format(records.summary.weekly_distance_km) + ' km');
        text('weekly-distance-detail', fmt.format(records.summary.weekly_activity_distance_km) + ' workout km + ' + fmt.format(records.summary.weekly_step_distance_km) + ' step km est.');
        text('weekly-elevation', fmt.format(records.summary.weekly_elevation_m) + ' m');
        text('weekly-steps', intFmt.format(records.summary.weekly_steps));
        drawChart(fitness);
        renderFitnessProjection(fitness);
        renderRecords(records);
        allActivities = activities;
        page = 0;
        renderActivityFilters();
        renderActivities();
        text('status', 'Live from intervals.icu. HRV ' + fmt.format(readiness.hrv.today || 0) + ', resting HR ' + fmt.format(readiness.resting_hr.today || 0) + ', load ratio ' + fmt.format(readiness.load.ratio || 0) + ', total load ' + fmt.format(records.summary.training_load) + '.');
      } catch (e) {
        text('status', e.message + '. Check backend logs and .env.');
      }
    }
    document.getElementById('refresh-btn').addEventListener('click', loadDashboard);
    document.getElementById('prev-page').addEventListener('click', function () { page -= 1; renderActivities(); });
    document.getElementById('next-page').addEventListener('click', function () { page += 1; renderActivities(); });
    document.getElementById('activity-search').addEventListener('input', function (event) {
      activityFilters.search = event.target.value;
      page = 0;
      renderActivities();
    });
    document.getElementById('activity-type-filter').addEventListener('change', function (event) {
      activityFilters.type = event.target.value;
      page = 0;
      renderActivities();
    });
    document.getElementById('activity-range-filter').addEventListener('change', function (event) {
      activityFilters.range = event.target.value;
      page = 0;
      renderActivities();
    });
    document.getElementById('fitness-chart').addEventListener('mousemove', updateChartHover);
    document.getElementById('fitness-chart').addEventListener('mouseleave', clearChartHover);
    document.addEventListener('click', function (event) {
      var card = event.target.closest('[data-activity-id]');
      if (card) openActivity(card.getAttribute('data-activity-id'));
      if (event.target.id === 'activity-modal') closeActivity();
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') closeActivity();
    });
    document.getElementById('modal-close').addEventListener('click', closeActivity);
    loadDashboard();
