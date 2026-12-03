import { buildArcLengthSampler, chaikinSmooth, Pt } from '../core/curve';
import { DEG2RAD, fourPointStarPath, lerpColor } from '../core/math';
import { GeneratorDefinition } from '../core/types';
import { choice, ink, normalizedPointer, sceneFor, slider } from './designControls';

export const pathOrnaments: GeneratorDefinition = {
  id: 'pathOrnaments', name: '沿路径装饰', enName: 'Path ornaments', category: 'interactive', categoryLabel: '采样与交互',
  description: '沿手绘轨迹或闭合轮廓等距排列缝线、珠链与四角星。',
  interactionHint: '在画布上拖出一条新轨迹；开启闭合可连接首尾。',
  params: [choice('motif','装饰单元',{star:'四角星',bead:'圆珠',stitch:'缝线'}),
    slider('spacing','单元间距',16,120), slider('size','单元半径',4,48), slider('taper','末端缩小 (%)',0,90),
    {type:'boolean',key:'closed',label:'闭合轨迹'}, {type:'boolean',key:'rotate',label:'跟随切线'}, ink],
  defaultParams: {motif:'star',spacing:54,size:27,taper:65,closed:false,rotate:true,ink:'#fac863'},
  presets: [
    {name:'流星轨迹',params:{motif:'star',taper:75},interactiveState:{}},
    {name:'玻璃珠链',params:{motif:'bead',spacing:33,size:15,taper:0,ink:'#73dfdb'},interactiveState:{}},
    {name:'闭环刺绣',params:{motif:'stitch',closed:true,spacing:26,size:10,taper:0,ink:'#ef977f'},interactiveState:{}},
  ],
  onCanvasInteract(ev,_p,state) {
    const point = normalizedPointer(ev);
    if (ev.type === 'pointerdown') return {points:[point]};
    if (ev.type !== 'pointermove' || !ev.isDragging) return null;
    const points: Pt[] = state.points ?? [];
    const last = points.at(-1);
    if (last && Math.hypot(last[0]-point[0], last[1]-point[1]) < 0.004) return null;
    return {points:[...points,point]};
  },
  buildScene(p,ctx) {
    const scene = sceneFor(ctx);
    const {width:w,height:h} = scene;
    const unit = Math.min(w,h)/1000;
    const drawn: Pt[] = ctx.interactiveState.points ?? [];
    const points: Pt[] = drawn.length ? chaikinSmooth(drawn.map(([x,y]) => [x*w,y*h]),1,p.closed) :
      Array.from({length:120},(_,i) => {
        if (p.closed) {
          const a = i*Math.PI/60;
          return [w*(0.5+0.35*Math.cos(a)),h*(0.5+0.32*Math.sin(a))];
        }
        const t = i/119;
        return [w*(0.09+0.82*t),h*(0.5-0.18*Math.sin(t*2*Math.PI))];
      });
    const sampler = buildArcLengthSampler(points,p.closed);
    const intervals = Math.max(1,Math.round(sampler.totalLength/(p.spacing*unit)));
    const count = sampler.totalLength === 0 ? 1 : intervals + (p.closed ? 0 : 1);
    for (let i=0;i<count;i++) {
      const t = i/intervals;
      const {x,y,deg} = sampler.sampleAt(sampler.totalLength*t);
      const r = p.size*unit*(1-p.taper/100*(p.closed ? (1-Math.cos(2*Math.PI*t))/2 : t));
      const angle = p.rotate ? deg : 0;
      if (p.motif === 'stitch') {
        const dx = r*Math.cos(angle*DEG2RAD), dy = r*Math.sin(angle*DEG2RAD);
        scene.line(x-dx,y-dy,x+dx,y+dy,{stroke:p.ink,strokeWidth:r*0.5,lineCap:'round'});
      } else if (p.motif === 'bead') {
        const fill = scene.addRadialGradient('bead-'+i,x-r*0.32,y-r*0.36,r*1.4,[
          {offset:0,color:'#ffffff'},{offset:0.25,color:p.ink},{offset:0.8,color:lerpColor(p.ink,'#10172e',0.73)},{offset:1,color:p.ink}]);
        scene.circle(x,y,r,{fill});
      } else {
        scene.path(fourPointStarPath(x,y,r,r*1.15),{fill:p.ink,transform:{rotateDeg:angle,rotateCx:x,rotateCy:y}});
      }
    }
    return scene;
  },
};
