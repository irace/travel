// Map each screen pixel back onto the same orthographic projection used for pins.
export function createSphere(overlay) {
  const surface = document.createElement("canvas");
  const gl = surface.getContext("webgl", { antialias: false, depth: false });
  if (!gl) return null;
  const program = gl.createProgram();
  function shader(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  shader(
    gl.VERTEX_SHADER,
    `
 attribute vec2 vertex;
 uniform vec2 extent;
 varying vec2 pos;
 void main(){
   pos=vertex*extent;
   gl_Position=vec4(vertex,0.,1.);
 }`,
  );
  shader(
    gl.FRAGMENT_SHADER,
    `
 precision highp float;
 varying vec2 pos;
 uniform vec3 rotation;
 uniform sampler2D atlas;
 uniform float radius;
 void main(){
   float d=length(pos);
   if(d>1.) {
     gl_FragColor=vec4(.035,.085,.11,1.)*(.14*exp(-.12*radius*(d-1.)));
     return;
   }
   float z=sqrt(max(0.,1.-dot(pos,pos)));
   float lat=asin(clamp(pos.y*rotation.z-z*rotation.y,-1.,1.));
   float lon=atan(pos.x,z*rotation.z+pos.y*rotation.y)-rotation.x;
   vec2 uv=vec2(.5+lon/6.283185307,.5-lat/3.141592654);
   gl_FragColor=texture2D(atlas,uv);
 }`,
  );
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW,
  );
  const v = gl.getAttribLocation(program, "vertex");
  gl.enableVertexAttribArray(v);
  gl.vertexAttribPointer(v, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const uniform = (name) => gl.getUniformLocation(program, name);
  const extent = uniform("extent"),
    turn = uniform("rotation"),
    size = uniform("radius");
  let uploaded;
  overlay.before(surface);
  return {
    surface,
    draw(atlas, w, h, radius, rotation) {
      if (
        gl.isContextLost() ||
        atlas.width > gl.getParameter(gl.MAX_TEXTURE_SIZE)
      )
        return false;
      if (uploaded !== atlas) {
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          atlas,
        );
        gl.generateMipmap(gl.TEXTURE_2D);
        uploaded = atlas;
      }
      if (
        surface.width !== overlay.width ||
        surface.height !== overlay.height
      ) {
        surface.width = overlay.width;
        surface.height = overlay.height;
        gl.viewport(0, 0, surface.width, surface.height);
      }
      const [lon, lat] = rotation.map((n) => (n * Math.PI) / 180);
      gl.uniform2f(extent, w / (2 * radius), h / (2 * radius));
      gl.uniform3f(turn, lon, Math.sin(lat), Math.cos(lat));
      gl.uniform1f(size, radius);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return true;
    },
  };
}
