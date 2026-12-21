import { crc32, deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

// Rasterize the cover, binding and check mark for the app manifest and
// Windows shortcut. Only the drawing instructions live in source control.
const ink = [40,38,48], cover = [195,174,255], paper = [238,235,250];
const angle = Math.PI / 20, cos = Math.cos(angle), sin = Math.sin(angle);
function inside(x,y,w,h,r) {
  const dx = Math.max(0, Math.abs(x) - w + r);
  const dy = Math.max(0, Math.abs(y) - h + r);
  return dx*dx + dy*dy <= r*r;
}
function stroke(x,y,x1,y1,x2,y2,r) {
  const dx = x2-x1, dy = y2-y1;
  const t = Math.min(1, Math.max(0, ((x-x1)*dx + (y-y1)*dy) / (dx*dx + dy*dy)));
  return (x-x1-t*dx)**2 + (y-y1-t*dy)**2 <= r*r;
}
function pixel(u, v, variant) {
  const scale = variant === 'mask' ? 66 : variant === 'desktop' ? 46 : 53;
  const x = scale * (u*cos - v*sin), y = scale * (v*cos + u*sin);
  if (x < -10 && [ -11, -4, 3, 10 ].some(k => stroke(x,y,-18,k,-12,k,1.1))) return ink;
  if (inside(x,y+1,14,17,4)) {
    if (Math.abs(x+10) < .85 || stroke(x,y,-4,-1,.5,3.5,1.5) || stroke(x,y,.5,3.5,9,-6,1.5)) return ink;
    return cover;
  }
  if (inside(x,y+1,16.1,19.1,6) || inside(x-1,y-1,16.1,19.1,6)) return ink;
  if (variant === 'desktop') return null;
  return variant === 'mask' || inside(u,v,.5,.5,.22) ? paper : null;
}
function integer(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}
function chunk(type, bytes) {
  const content = Buffer.concat([Buffer.from(type), bytes]);
  return Buffer.concat([integer(bytes.length), content, integer(crc32(content))]);
}
function png(size, variant) {
  const raw = Buffer.alloc(size * (1 + size*4));
  let offset = 0;
  for (let y = 0; y < size; y++) {
    offset++;
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, count = 0;
      for (let i = 0; i < 4; i++) {
        const color = pixel((x+.25+.5*(i%2))/size-.5, (y+.25+.5*(i>>1))/size-.5, variant);
        if (color) { r += color[0]; g += color[1]; b += color[2]; count++; }
      }
      raw[offset++] = r/count;
      raw[offset++] = g/count;
      raw[offset++] = b/count;
      raw[offset++] = 255*count/4;
    }
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
    chunk('IHDR',Buffer.concat([integer(size),integer(size),Buffer.from([8,6,0,0,0])])),
    chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}

for (const size of [192,512,'mask']) {
  writeFileSync(new URL('./public/icon-' + size + '.png',import.meta.url),png(size === 'mask' ? 512 : size,size));
}
const icon = png(256,'desktop');
const header = Buffer.from([0,0,1,0,1,0,0,0,0,0,1,0,32,0,0,0,0,0,22,0,0,0]);
header.writeUInt32LE(icon.length,14);
writeFileSync(new URL('./public/daybook.ico',import.meta.url), Buffer.concat([header,icon]));
