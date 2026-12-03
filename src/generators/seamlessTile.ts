import { fourPointStarPath, describeArc, fmt } from '../core/math';
import { GeneratorDefinition } from '../core/types';
import { accent, choice, ink, normalizedPointer, sceneFor, slider } from './designControls';

export const seamlessTile: GeneratorDefinition = {
  id:'seamlessTile',name:'无缝纹样',enName:'Seamless repeat tile',category:'geometric',categoryLabel:'几何与曲线',
  description:'齐列、半落位与镜像排列的星纹、花瓣和拱形花砖，可导出单块连续纹样。',
  interactionHint:'拖动画布移动图案，右下角查看 3×3 拼接。',
  params:[choice('layout','排列',{straight:'齐列',offset:'半落位',mirror:'镜像'}),choice('motif','单元',{arch:'拱形',flower:'花瓣',star:'星纹'}),
    slider('pairs','横纵重复组数',1,4),slider('scale','单元大小 (%)',30,115),ink,accent],
  defaultParams:{layout:'offset',motif:'arch',pairs:2,scale:94,ink:'#ec896c',accent:'#eecb8a'},
  presets:[{name:'陶土拱砖',params:{layout:'mirror',motif:'arch'}},{name:'半落位花布',params:{motif:'flower',ink:'#a4b99a',accent:'#ecd6b6'}},
    {name:'星纹包装纸',params:{motif:'star',layout:'straight',ink:'#89babc',accent:'#d4a55b'}}],
  onCanvasInteract(ev,_p,state) {
    const [x,y] = normalizedPointer(ev);
    if (ev.type==='pointerdown') return {...state,grab:[x,y],origin:state.shift??[0,0]};
    if (ev.type==='pointermove' && ev.isDragging && state.grab)
      return {...state,shift:[state.origin[0]+x-state.grab[0],state.origin[1]+y-state.grab[1]]};
    return null;
  },
  buildScene(p,ctx) {
    const scene=sceneFor(ctx);
    const n=p.pairs*2, cw=scene.width/n, ch=scene.height/n;
    const [dx,dy]=ctx.interactiveState.shift??[0,0];
    const wrap=(v:number)=>((v%1)+1)%1;
    const r=Math.min(cw,ch)*0.43*p.scale/100;
    scene.setClipPath(`M0 0H${scene.width}V${scene.height}H0Z`);
    for(let row=0;row<n;row++) {
      for(let col=0;col<n;col++) {
        const odd=Math.abs(row)%2;
        const x=(col+0.5+wrap(dx)*n+(p.layout==='offset'?odd/2:0))*cw;
        const y=(row+0.5+wrap(dy)*n)*ch;
        // Wrap centers into the tile; draw one periodic copy on each side.
        const cx=wrap(x/scene.width)*scene.width, cy=wrap(y/scene.height)*scene.height;
        const a=(row+col)%2?p.accent:p.ink;
        const b=(row+col)%2?p.ink:p.accent;
        for(const px of [cx-scene.width,cx,cx+scene.width]) for(const py of [cy-scene.height,cy,cy+scene.height]) {
          if(px+1.1*r<0||py+1.1*r<0||px-1.1*r>scene.width||py-1.1*r>scene.height) continue;
          const transform={rotateDeg:p.layout==='mirror'&&odd?180:0,rotateCx:px,rotateCy:py};
          if(p.motif==='arch') {
            for(const k of [1,0.68,0.36]) {
              const rad=r*k;
              const d=`M${fmt(px-rad)} ${fmt(py+r*0.68)} V${fmt(py)} A${fmt(rad)} ${fmt(rad)} 0 0 1 ${fmt(px+rad)} ${fmt(py)} V${fmt(py+r*0.68)}`;
              scene.path(d,{stroke:k===0.68?b:a,strokeWidth:r*0.13,transform});
            }
          } else if(p.motif==='flower') {
            for(let i=0;i<4;i++) {
              const theta=Math.PI/2*i;
              scene.path(describeArc(px+r*0.48*Math.cos(theta),py+r*0.48*Math.sin(theta),r*0.47,0,360),{fill:a});
            }
            scene.circle(px,py,r*0.24,{fill:b});
          } else {
            scene.path(fourPointStarPath(px,py,r*0.72,r),{fill:a});
            scene.circle(px+r*0.72,py-r*0.65,r*0.13,{fill:b,transform});
          }
        }
      }
    }
    return scene;
  },
};
