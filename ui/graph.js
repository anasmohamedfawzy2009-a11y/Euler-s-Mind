export function drawGraph(canvas) {
  const scale = window.devicePixelRatio || 1;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  canvas.width = w*scale; canvas.height = h*scale;
  const c = canvas.getContext("2d");
  c.scale(scale,scale);
  const dark = document.documentElement.dataset.theme === "dark";
  const axis = dark ? "#88aa95" : "#6d907e";
  const text = dark ? "#d0e0cf" : "#4e7162";
  const ink = dark ? "#c0dfbb" : "#235f4e";
  const unit = Math.min((w-90)/10,(h-55)/7), ox = w*.5-unit*2.2, oy = h*.49+unit*1.65;
  const px = x => ox+x*unit, py = y => oy-y*unit;
  function line(x1,y1,x2,y2,color,width) {
    c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.strokeStyle=color;c.lineWidth=width;c.stroke();
  }
  c.fillStyle=dark?"#466750":"#b4d0aa";c.beginPath();c.moveTo(px(0),py(1));c.lineTo(px(4),py(1));c.lineTo(px(4),py(4));c.fill();
  line(22,oy,w-22,oy,axis,1.4);line(ox,h-18,ox,18,axis,1.4);
  c.font="13px monospace";c.fillStyle=text;
  for(let x=-16;x<18;x++){const p=px(x);if(p<32||p>w-36)continue;line(p,oy-3,p,oy+4,axis,1);if(x%2===0)c.fillText(x,p-4,oy+19);}
  for(let y=-8;y<12;y++){const p=py(y);if(p<38||p>h-36)continue;line(ox-4,p,ox+4,p,axis,1);if(y && y%2===0)c.fillText(y,ox-22,p+4);}
  c.font="italic 16px Georgia";c.fillText("x",w-22,oy-9);c.fillText("y",ox+9,19);
  c.setLineDash([5,4]);line(px(0),py(1),px(4),py(1),dark?"#96b99a":"#557f65",1.5);line(px(4),py(1),px(4),py(4),dark?"#96b99a":"#557f65",1.5);c.setLineDash([]);
  line(px(-2.1),py(-.575),px(6.4),py(5.8),ink,3.5);
  for(const [x,y] of [[0,1],[4,4]]){c.beginPath();c.arc(px(x),py(y),6,0,Math.PI*2);c.fillStyle="#e9ad67";c.fill();c.lineWidth=2.4;c.strokeStyle=ink;c.stroke();}
  c.font="italic 18px Georgia";c.fillStyle=text;c.fillText("(4, 4)",px(4)+11,py(4)+13);
}
