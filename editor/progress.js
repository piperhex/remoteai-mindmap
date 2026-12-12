// Xmind's portable task markers use eighths. Keep the numeric value visible as a label, and record
// which label we added so an existing label with the same text always survives a round trip.
const stages = ['task-start', 'task-oct', 'task-quarter', 'task-3oct', 'task-half',
  'task-5oct', 'task-3quar', 'task-7oct', 'task-done'];
const last = stages.length - 1;

function stage(percent) {
  if (percent === 0) return 0;
  if (percent === 100) return last;
  return Math.min(last - 1, Math.max(1, Math.round(percent * last / 100)));
}

export function progressLabel(mark) {
  if (mark.hideTask || mark.progress == null || mark.progress === 0 || mark.progress === 100) return;
  const label = mark.progress + '%';
  if (!mark.labels?.includes(label)) return label;
}

export function addMarkers(topic, mark) {
  const markers = [];
  if (mark.priority) markers.push({ markerId: 'priority-' + mark.priority });
  if (!mark.hideTask && mark.progress != null) markers.push({ markerId: stages[stage(mark.progress)] });
  else if (!mark.hideTask && mark.todo != null) markers.push({ markerId: stages[mark.todo ? last : 0] });
  if (markers.length) topic.markers = markers;
  const label = progressLabel(mark);
  if (label) topic.labels = [...topic.labels || [], label];
}

export function readMarkers(mark, markers, labels) {
  for (const marker of markers) {
    const priority = /^priority-([1-9])$/.exec(marker?.markerId);
    if (priority) mark.priority = Number(priority[1]);
    const index = stages.indexOf(marker?.markerId);
    if (index < 0) continue;
    const values = labels.filter(text => /^(?:100|[0-9]{1,2})%$/.test(text))
      .map(value => Number.parseInt(value, 10)).filter(value => stage(value) === index);
    mark.progress = values.length === 1 ? values[0] : Math.round(index * 100 / last);
  }
}

export function restoreProgress(mark, settings, generated) {
  if (generated && mark.labels?.at(-1) === settings.progress + '%') {
    mark.labels.pop();
    if (!mark.labels.length) delete mark.labels;
  }
  if (settings.todo != null && settings.progress == null) delete mark.progress;
}
