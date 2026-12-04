(() => {
  const previews = [...document.querySelectorAll('.bt-uhost[data-folded]')];
  if (!previews.length) throw new Error('No folded native user message to verify');
  return previews.map(host => {
    const frame = host.getBoundingClientRect();
    const body = host.querySelector('.bt-fold-body');
    const bubble = host.querySelector('[data-message-bubble]');
    if (!body || !bubble || !bubble.textContent.trim()) throw new Error('Missing native preview text');
    const preview = body.getBoundingClientRect();
    const surface = bubble.getBoundingClientRect();
    if (preview.left < frame.left - 1 || preview.right > frame.right + 1 || surface.left < frame.left - 1 || surface.right > frame.right + 1) throw new Error('Native preview overflows its message frame');
    return {frameWidth:frame.width,previewWidth:preview.width,bubbleWidth:surface.width,left:surface.left,right:surface.right,textLength:bubble.textContent.length};
  });
})()
