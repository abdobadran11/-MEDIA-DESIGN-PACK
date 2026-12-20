const assert=require('node:assert/strict');
const {detectBorders,geometry}=require('./app.js');
const fixture=(kind)=>{const w=200,h=200,d=new Uint8Array(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++){
let v=(x*7+y*11)%255;let rgb=[v,(v+43)%255,(v+93)%255];
if(kind==='solid'&&(x<20||x>=180||y<20||y>=180))rgb=[255,255,255];
if(kind==='gold'&&(x===10||x===189||y===10||y===189))rgb=[224,185,80];
d.set([...rgb,255],(y*w+x)*4)}return detectBorders(d,w,h)};
assert.deepEqual(fixture('solid'),[10,10,10,10]);assert.deepEqual(fixture('clean'),[0,0,0,0]);assert.deepEqual(fixture('gold'),[5.5,5.5,5.5,5.5]);
assert.deepEqual(geometry(200,200,[10,10,10,10]),{x:20,y:20,w:160,h:160});
assert.throws(()=>geometry(200,200,[45,0,45,0]));
console.log('5/5 frame detection and geometry tests passed');
