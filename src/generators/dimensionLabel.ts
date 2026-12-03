import { Pt } from '../core/curve';
import { GeneratorDefinition } from '../core/types';
import { choice, ink, normalizedPointer, sceneFor, slider } from './designControls';

let measureContext: CanvasRenderingContext2D | null = null;
function measureLabelWidth(label: string, size: number, family: string) {
  if (typeof document !== 'undefined') {
    measureContext ??= document.createElement('canvas').getContext('2d');
    if (measureContext) {
      measureContext.font = `800 ${size}px ${family}`;
      return measureContext.measureText(label).width;
    }
  }
  return Array.from(label).length * size;
}

const start:Pt=[0.22,0.68],end:Pt=[0.76,0.32];
export const dimensionLabel:GeneratorDefinition={
  id:'dimensionLabel',name:'尺寸标注与引出线',enName:'Dimension and callout',category:'interactive',categoryLabel:'采样与交互',
  description:'拖出锚点、折线与编号，制作可叠在产品图上的标注。',
  interactionHint:'从物件锚点拖到标签位置。再次拖动已有端点可微调。',
  params:[choice('mode','标注形式',{leader:'引出线',dimension:'尺寸线'}),
    {key:'label',label:'注释文字',type:'text'}, {key:'number',label:'编号',type:'text'},
    choice('tip','端点',{ring:'圆点',arrow:'箭头'}),slider('weight','线宽',1,12),slider('font','字号',15,66),
    slider('textGap','文字距线（正上 / 负下）',-120,120),ink],
  defaultParams:{mode:'leader',label:'FRAME JOINT',number:'01',tip:'ring',weight:3,font:31,textGap:8,ink:'#9dd6ce'},
  presets:[{name:'部件引出线',params:{}},{name:'双端尺寸线',params:{mode:'dimension',label:'125 mm',number:'',tip:'arrow'}},
    {name:'装配索引',params:{label:'固定螺栓',number:'A3',tip:'arrow',ink:'#e9ab6f'}}],
  onCanvasInteract(ev,_p,state){
    const pos=normalizedPointer(ev);
    if(ev.type==='pointerdown'){
      const a:Pt=state.a??start,b:Pt=state.b??end;
      const hit=(v:Pt)=>Math.hypot(v[0]-pos[0],v[1]-pos[1])<0.055;
      if(hit(a)) return {...state,drag:'a',a:pos};
      if(hit(b)) return {...state,drag:'b',b:pos};
      return {a:pos,b:pos,drag:'b'};
    }
    if(ev.type==='pointermove'&&ev.isDragging&&state.drag) return {...state,[state.drag]:pos};
    if(ev.type==='pointerup') return {...state,drag:null};
    return null;
  },
  buildScene(p,ctx){
    const scene=sceneFor(ctx),w=scene.width,h=scene.height,unit=Math.min(w,h)/1000;
    const [ax,ay]=ctx.interactiveState.a??start,[bx,by]=ctx.interactiveState.b??end;
    const x=ax*w,y=ay*h,tx=bx*w,ty=by*h;
    const stroke={stroke:p.ink,strokeWidth:p.weight*unit,lineCap:'round' as const,lineJoin:'round' as const};
    const label=[p.number,p.label].filter(Boolean).join('  /  ');
    const fs=p.font*unit;
    // Both renderers center text vertically. Measure clearance from the edge of
    // the text box and include the half-width of the stroke on the chosen side.
    const gap = p.textGap ?? 8;
    const clearance = fs * 0.6 + stroke.strokeWidth / 2 + Math.abs(gap) * unit;
    const labelOffset = gap < 0 ? clearance : -clearance;
    function tip(px:number,py:number,angle:number){
      if(p.tip==='ring'){
        scene.circle(px,py,unit*9,stroke);scene.circle(px,py,unit*3,{fill:p.ink});return;
      }
      const side=(sign:number):Pt=>[px+unit*17*Math.cos(angle+sign*0.36),py+unit*17*Math.sin(angle+sign*0.36)];
      scene.polyline([side(-1),[px,py],side(1)],false,stroke);
    }
    if(p.mode==='dimension'){
      const theta=Math.atan2(ty-y,tx-x),nx=-Math.sin(theta),ny=Math.cos(theta);
      scene.line(x,y,tx,ty,stroke);
      for(const [px,py] of [[x,y],[tx,ty]]) scene.line(px-12*unit*nx,py-12*unit*ny,px+12*unit*nx,py+12*unit*ny,stroke);
      tip(x,y,theta);tip(tx,ty,theta+Math.PI);
      const cx=(x+tx)/2,cy=(y+ty)/2,deg=theta*180/Math.PI;
      scene.text({content:label,x:cx,y:cy+labelOffset,fontSize:fs,anchor:'middle'},{
        fill:p.ink,transform:{rotateCx:cx,rotateCy:cy,rotateDeg:deg>90?deg-180:deg< -90?deg+180:deg}});
    }else{
      const dir=tx>=x?1:-1, elbow=tx-dir*Math.min(Math.abs(tx-x)*0.65,Math.max(fs*2,label.length*fs*0.55));
      // Keep a returning diagonal out of long labels on either side of the shelf.
      const labelY = ty + labelOffset;
      const labelHeight = fs * 1.2;
      const fontFamily = 'sans-serif';
      const labelWidth = measureLabelWidth(label,fs,fontFamily) + 4 * unit;
      const left = dir > 0 ? tx - labelWidth : tx - 2 * unit;
      const top = labelY - labelHeight / 2;
      const clipId = scene.addClipPath('leader-label-clearance',
        `M0 0H${w}V${h}H0Z M${left} ${top}h${labelWidth+2*unit}v${labelHeight}h-${labelWidth+2*unit}Z`, 'evenodd');
      scene.polyline([[x,y],[elbow,ty],[tx,ty]],false,{...stroke,clipId});
      tip(x,y,Math.atan2(ty-y,elbow-x));
      scene.text({content:label,x:tx,y:labelY,fontFamily,anchor:dir>0?'end':'start',fontSize:fs}, {fill:p.ink});
    }
    return scene;
  },
};
