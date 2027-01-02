export function scoreTrack($, text, onFrame) {
  let result = null, position = 0;
  const panel = $('review-track');
  const canvas = $('score-map');
  const label = $('track-label');
  const detail = $('track-detail');
  const ctx = canvas.getContext('2d');
  const background = document.createElement('canvas');
  background.width = canvas.width;
  background.height = canvas.height;
  const draw = () => {
    if (!ctx || !result?.scores?.length || !result.coverage?.fps) {
      if (panel) panel.hidden = true;
      return;
    }
    panel.hidden = false;
    const scores = result.scores;
    const width = canvas.width;
    const height = canvas.height;
    const max = Math.max(0.000001, result.peakScore);
    const threshold = Number(result.threshold) || 0;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#151916';
    ctx.fillRect(0, 0, width, height);
    for (let i = 0; i < scores.length; i++) {
      const x = i * width / scores.length;
      const w = Math.max(1, width / scores.length - 1);
      const score = scores[i];
      ctx.fillStyle = score > threshold ? '#ff987d' : '#7f9a89';
      ctx.fillRect(x, height - 8 - Math.max(2, score / max * (height - 18)), w, height - 8);
    }
    const first = result.coverage.startFrameA;
    const span = Math.max(1, result.coverage.framesCompared);
    const marker = (result.peakFrame - first + .5) / span;
    ctx.fillStyle = '#cbf977';
    ctx.fillRect(Math.max(0, Math.min(width - 2, marker * width)), 0, 2, height);
    label.textContent = text('Measured frame scores', '逐帧测量分数');
    detail.textContent = text(`${scores.length} frames · red exceeds ${Number(threshold).toPrecision(3)}`,
      `${scores.length} 帧 · 红色超过 ${Number(threshold).toPrecision(3)} 阈值`);
    canvas.setAttribute('aria-valuemin', first);
    canvas.setAttribute('aria-valuemax', first + span - 1);
    background.getContext('2d').drawImage(canvas,0,0);
  };
  canvas?.addEventListener('pointerdown', event => {
    if (!result?.coverage?.framesCompared) return;
    const rect = canvas.getBoundingClientRect();
    const index = Math.max(0, Math.min(result.coverage.framesCompared - 1,
      Math.floor((event.clientX - rect.left) / rect.width * result.coverage.framesCompared)));
    onFrame(result.coverage.startFrameA + index);
  });
  canvas?.addEventListener('keydown', event => {
    if (!result?.coverage?.framesCompared || !['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const current = position - result.coverage.startFrameA;
    const next = event.key === 'ArrowLeft' ? current - 1 : event.key === 'ArrowRight' ? current + 1 :
      event.key === 'Home' ? 0 : result.coverage.framesCompared - 1;
    onFrame(result.coverage.startFrameA + Math.max(0, Math.min(result.coverage.framesCompared - 1, next)));
  });
  return {
    set(next) { result = next; draw(); },
    move(time) {
      if (!result?.coverage?.fps || !ctx) return;
      const index = (time * result.coverage.fps - result.coverage.startFrameA) /
        Math.max(1, result.coverage.framesCompared);
      const x = Math.max(0, Math.min(canvas.width - 2, index * canvas.width));
      position = Math.max(result.coverage.startFrameA, Math.min(
        result.coverage.startFrameA + result.coverage.framesCompared - 1, Math.floor(time * result.coverage.fps)));
      canvas.setAttribute('aria-valuenow', position);
      ctx.drawImage(background, 0, 0);
      ctx.fillStyle = '#fff';
      ctx.fillRect(x, 0, 2, canvas.height);
    }
  };
}
