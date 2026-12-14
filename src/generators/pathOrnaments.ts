import { buildArcLengthSampler, chaikinSmooth, Pt } from '../core/curve';
import { DEG2RAD, fourPointStarPath, lerpColor, starPath } from '../core/math';
import { GeneratorDefinition } from '../core/types';
import { choice, ink, normalizedPointer, sceneFor, slider } from './designControls';

export const pathOrnaments: GeneratorDefinition = {
  id: 'pathOrnaments', name: '沿路径装饰', enName: 'Path ornaments', category: 'interactive', categoryLabel: '采样与交互',
  description: '沿手绘轨迹排列星形、珠链与缝线，也可在弧线上下单侧或双侧排列边饰。',
  interactionHint: '手绘模式可拖出轨迹；弧线模式可调整弯度、图案位置与间距。',
  params: [
    choice('trajectory','轨迹',{draw:'手绘轨迹',arc:'弧线'}),
    { ...slider('sag','弧线弯度 (%)',-35,35), visibleWhen: p => p.trajectory === 'arc' },
    { ...choice('side','图案位置',{below:'弧线下方',above:'弧线上方',both:'上下两侧'}), visibleWhen: p => p.trajectory === 'arc' },
    { ...choice('pairing','双侧排法',{aligned:'对齐',stagger:'错位'}), visibleWhen: p => p.trajectory === 'arc' && p.side === 'both' },
    { ...choice('upperMotif','上排图案',{same:'跟随下排',circle:'圆点',star:'四角星',fiveStar:'五角星',bead:'圆珠',stitch:'缝线'}),
      visibleWhen: p => p.trajectory === 'arc' && p.side === 'both' },
    { ...slider('arcGap','图案距弧线',0,80), visibleWhen: p => p.trajectory === 'arc' },
    { ...slider('arcWidth','弧线粗细',1,16), visibleWhen: p => p.trajectory === 'arc' },
    choice('motif','装饰单元',{star:'四角星',bead:'圆珠',circle:'圆点',fiveStar:'五角星',stitch:'缝线'}),
    slider('spacing','单元间距',16,120), slider('size','单元半径',4,48), slider('taper','末端缩小 (%)',0,90),
    {type:'boolean',key:'closed',label:'闭合轨迹',visibleWhen:p => p.trajectory !== 'arc'}, {type:'boolean',key:'rotate',label:'跟随切线'}, ink],
  defaultParams: {trajectory:'draw',sag:18,side:'below',pairing:'aligned',upperMotif:'same',arcGap:5,arcWidth:3,motif:'star',spacing:54,size:27,taper:65,closed:false,rotate:true,ink:'#fac863'},
  presets: [
    {name:'垂弧金珠边饰',params:{trajectory:'arc',motif:'circle',spacing:52,size:10,taper:0,ink:'#edbc67'}},
    {name:'双侧错落星珠',params:{trajectory:'arc',side:'both',pairing:'stagger',upperMotif:'fiveStar',motif:'circle',spacing:48,size:13,taper:0}},
    {name:'流星轨迹',params:{motif:'star',taper:75},interactiveState:{}},
    {name:'玻璃珠链',params:{motif:'bead',spacing:33,size:15,taper:0,ink:'#73dfdb'},interactiveState:{}},
    {name:'闭环刺绣',params:{motif:'stitch',closed:true,spacing:26,size:10,taper:0,ink:'#ef977f'},interactiveState:{}},
  ],
  onRandomize(p, _state, rng, options) {
    if (options?.lockStructure) return {};
    if (p.trajectory === 'arc' && rng() < 0.32) p.side = 'both';
    p.size = Math.min(p.size, Math.max(4, Math.floor(p.spacing * (0.24 + rng() * 0.2))));
    if (rng() < 0.4) p.taper = 0;
    return { params: p };
  },
  onCanvasInteract(ev,p,state) {
    if (p.trajectory === 'arc') return null;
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
    const arc = p.trajectory === 'arc';
    const closed = !arc && p.closed;
    const points: Pt[] = !arc && drawn.length ? chaikinSmooth(drawn.map(([x,y]) => [x*w,y*h]),1,closed) :
      Array.from({length:120},(_,i) => {
        if (closed) {
          const a = i*Math.PI/60;
          return [w*(0.5+0.35*Math.cos(a)),h*(0.5+0.32*Math.sin(a))];
        }
        const t = i/119;
        if (arc) return [w*(0.09+0.82*t), h*(0.5+((p.sag ?? 18)/100)*(4*t*(1-t)-0.5))];
        return [w*(0.09+0.82*t),h*(0.5-0.18*Math.sin(t*2*Math.PI))];
      });
    const lineWidth = (p.arcWidth ?? 3)*unit;
    if (arc) scene.polyline(points,false,{stroke:p.ink,strokeWidth:lineWidth,lineCap:'round'});
    const sampler = buildArcLengthSampler(points,closed);
    const intervals = Math.max(1,Math.round(sampler.totalLength/(p.spacing*unit)));
    const count = sampler.totalLength === 0 ? 1 : intervals + (closed ? 0 : 1);
    const drawRow = (direction: number, motif: string, stagger: boolean) => {
      const rowCount = stagger ? intervals : count;
      for (let i=0;i<rowCount;i++) {
        const t = (i + (stagger ? 0.5 : 0))/intervals;
        const sample = sampler.sampleAt(sampler.totalLength*t);
        const r = p.size*unit*(1-p.taper/100*(closed ? (1-Math.cos(2*Math.PI*t))/2 : t));
        const angle = p.rotate ? sample.deg : 0;
        const offset = direction * (r + lineWidth/2 + (p.arcGap ?? 5)*unit);
        const x = sample.x - offset*Math.sin(sample.deg*DEG2RAD);
        const y = sample.y + offset*Math.cos(sample.deg*DEG2RAD);
        if (motif === 'stitch') {
          const dx = r*Math.cos(angle*DEG2RAD), dy = r*Math.sin(angle*DEG2RAD);
          scene.line(x-dx,y-dy,x+dx,y+dy,{stroke:p.ink,strokeWidth:r*0.5,lineCap:'round'});
        } else if (motif === 'circle') {
          scene.circle(x,y,r,{fill:p.ink});
        } else if (motif === 'fiveStar') {
          scene.path(starPath(x,y,r,r*0.42,5,angle-90),{fill:p.ink});
        } else if (motif === 'bead') {
          const fill = scene.addRadialGradient('bead-'+direction+'-'+i,x-r*0.32,y-r*0.36,r*1.4,[
            {offset:0,color:'#ffffff'},{offset:0.25,color:p.ink},{offset:0.8,color:lerpColor(p.ink,'#10172e',0.73)},{offset:1,color:p.ink}]);
          scene.circle(x,y,r,{fill});
        } else {
          scene.path(fourPointStarPath(x,y,r,r*1.15),{fill:p.ink,transform:{rotateDeg:angle,rotateCx:x,rotateCy:y}});
        }
      }
    };
    if (arc && p.side === 'both') {
      const upper = !p.upperMotif || p.upperMotif === 'same' ? p.motif : p.upperMotif;
      drawRow(-1, upper, p.pairing === 'stagger');
      drawRow(1, p.motif, false);
    } else {
      drawRow(arc ? (p.side === 'above' ? -1 : 1) : 0, p.motif, false);
    }
    return scene;
  },
};
