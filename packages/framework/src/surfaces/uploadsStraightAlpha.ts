/**
 * Whether an `ImageBitmap` uploaded here lands in its texture with its
 * colors not multiplied by its alpha, where the blend (`ONE`,
 * `ONE_MINUS_SRC_ALPHA`) takes them to be multiplied.
 *
 * WebGL ignores `UNPACK_PREMULTIPLY_ALPHA_WEBGL` for a bitmap and goes by
 * the bitmap's own alpha, which browsers keep differently: a WebKit view
 * gives a straight texture. Taken as premultiplied, a straight edge pixel
 * adds its whole color over what is under it: the antialiased edge of a
 * frame's white background, white at half alpha, came out solid white
 * over a dark board, a line around every frame zoomed out, and a name
 * faded to a tenth showed at full strength, with a halo. One white pixel at half
 * alpha, uploaded as the tiles are, tells which: premultiplied, it is
 * kept at half strength. Where it is straight the shader multiplies it.
 * Mipmaps averaged from straight colors still leave an edge drawn
 * smaller a shade dark; a still tile is drawn a pixel to a pixel and
 * reads none.
 */
export function uploadsStraightAlpha(gl: WebGL2RenderingContext): boolean {
  if (typeof OffscreenCanvas !== 'function') {
    return false;
  }
  const canvas = new OffscreenCanvas(1, 1);
  const context = canvas.getContext('2d');
  if (context === null) {
    return false;
  }
  context.fillStyle = 'rgba(255, 255, 255, 0.5)';
  context.fillRect(0, 0, 1, 1);
  const bitmap = canvas.transferToImageBitmap();
  const texture = gl.createTexture();
  const framebuffer = gl.createFramebuffer();
  const pixel = new Uint8Array(4);
  try {
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  } finally {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(framebuffer);
    gl.deleteTexture(texture);
    bitmap.close();
  }
  return pixel[3] > 0 && pixel[0] > pixel[3] + 32;
}
