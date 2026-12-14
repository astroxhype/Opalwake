import { makeProgram } from './renderer.js';
import { tabFragment } from './tabs-shader.js';
export function renderTabLens(canvas,mask,transparent=true) {
  const gl=canvas.getContext('webgl2',{alpha:transparent,antialias:false,depth:false});
  if (!gl) throw new Error('WebGL 2 unavailable');
  const shader=makeProgram(gl,tabFragment);
  gl.useProgram(shader);
  const loc=name=>gl.getUniformLocation(shader,name);
  const bar=loc('bar'),lens=loc('lens'),lift=loc('lift');
  gl.uniform1i(loc('transparent'),+transparent);
  function texture(unit,name) {
    gl.activeTexture(gl.TEXTURE0+unit);
    gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.uniform1i(loc(name),unit);
  }
  const upload=source=>gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);
  texture(1,'ink');
  upload(mask);
  gl.generateMipmap(gl.TEXTURE_2D);
  texture(0,'backdrop');
  let previous;
  const draw=(g,page)=>{
    if (previous!==page) {
      upload(page);
      gl.generateMipmap(gl.TEXTURE_2D);
      previous=page;
    }
    gl.uniform2f(bar,g.barWidth,g.barHeight);
    gl.uniform4f(lens,g.x,g.y,g.width,g.height);
    gl.uniform1f(lift,g.lift);
    gl.drawArrays(gl.TRIANGLES,0,3);
  };
  draw.invalidate=()=>{previous=null;};
  return draw;
}
