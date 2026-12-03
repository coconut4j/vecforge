import { Pt, pointsToSmoothPath } from '../core/curve';
import { describeArc, regularPolygonPath } from '../core/math';
import { GeneratorDefinition } from '../core/types';
import { choice, ink, normalizedPointer, sceneFor, slider } from './designControls';

export const foldStencil:GeneratorDefinition={
  id:'foldStencil',name:'折纸镂空',enName:'Folded stencil',category:'interactive',categoryLabel:'采样与交互',
  description:'在一个扇区画出切口，旋转复制为带透明孔洞的剪纸窗花。',
  interactionHint:'在中心右侧拖画一个封闭切口，松开后按折数重复。切口会收进扇区以保留纸桥。',
  params:[slider('folds','折数',3,16),slider('bridge','留桥宽度',4,40),
    choice('outline','外形',{round:'圆形',polygon:'多边形'}),choice('cut','切口形状',{leaf:'柳叶',diamond:'菱形'}),
    {key:'invert',label:'只取切片',type:'boolean'},ink],
  defaultParams:{folds:8,bridge:12,outline:'round',cut:'leaf',invert:false,ink:'#ec695b'},
  presets:[{name:'八瓣窗花',params:{},interactiveState:{}},{name:'六折菱花',params:{folds:6,outline:'polygon',cut:'diamond'},interactiveState:{}},
    {name:'十二叶花环',params:{folds:12,invert:true},interactiveState:{}}],
  customActions:[{id:'resetCut',label:'恢复预设切口'}],
  onAction:()=>({interactiveState:{}}),
  onCanvasInteract(ev,_p,state){
    const point=normalizedPointer(ev);
    if(ev.type==='pointerdown') return {draft:[point],cut:state.cut};
    if(ev.type==='pointermove'&&ev.isDragging&&state.draft) return {...state,draft:[...state.draft,point]};
    if(ev.type==='pointerup'&&state.draft) return {cut:state.draft.length>=3?state.draft:state.cut};
    return null;
  },
  buildScene(p,ctx){
    const scene=sceneFor(ctx), w=scene.width,h=scene.height,cx=w/2,cy=h/2,r=Math.min(w,h)*0.43;
    const outer=p.outline==='round'?describeArc(cx,cy,r,0,360):regularPolygonPath(cx,cy,r,p.folds,0);
    const input:Pt[]=ctx.interactiveState.draft?.length>=3?ctx.interactiveState.draft:ctx.interactiveState.cut??[];
    const margin=p.bridge/100;
    const custom=input.map(([x,y]):Pt=>[(x*w-cx)/r,(y*h-cy)/r]);
    const leaf:Pt[]=[[0.17,0],[0.42,-0.78],[0.7,-1],[0.88,0],[0.67,0.87],[0.4,0.65]];
    const diamond:Pt[]=[[0.19,0],[0.57,-0.8],[0.88,0],[0.57,0.8]];
    const cuts:string[]=[];
    for(let i=0;i<p.folds;i++){
      const theta=2*Math.PI*i/p.folds;
      const points=(custom.length?custom:p.cut==='leaf'?leaf:diamond).map(([x,y]):Pt=>{
        const radial=Math.min(0.93-margin*0.22,Math.max(0.12,x));
        const halfWidth=radial*Math.tan(Math.PI/p.folds)*(1-margin);
        const offset=custom.length?Math.min(halfWidth,Math.max(-halfWidth,y)):y*halfWidth;
        return [cx+r*(radial*Math.cos(theta)-offset*Math.sin(theta)),cy+r*(radial*Math.sin(theta)+offset*Math.cos(theta))];
      });
      cuts.push(pointsToSmoothPath(points,true,!custom.length&&p.cut==='leaf'));
    }
    scene.path([p.invert?'':outer,...cuts].join(' '),{fill:p.ink,fillRule:'evenodd'});
    return scene;
  },
};
