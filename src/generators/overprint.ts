import { describeArc, fourPointStarPath, hexToRgb, rgbToHex, fmt } from '../core/math';
import { GeneratorDefinition } from '../core/types';
import { accent, choice, ink, sceneFor, slider } from './designControls';

export const overprint:GeneratorDefinition={
  id:'overprint',name:'分色套印',enName:'Two-ink overprint',category:'geometric',categoryLabel:'几何与曲线',
  description:'上传图片生成双色网点，可分别导出两张色版，并预览错版叠印。',
  params:[choice('motif','图稿',{solar:'日轮',spark:'星芒',photo:'图片网点'}),
    {key:'source',label:'待分色图片',type:'image',visibleWhen:p=>p.motif==='photo'},
    slider('offsetX','横向错版 (%)',-30,30),slider('offsetY','纵向错版 (%)',-30,30),
    slider('density','网点列数',12,64),choice('plate','查看色版',{both:'合印',first:'第一版',second:'第二版'}),ink,accent],
  defaultParams:{motif:'photo',offsetX:1,offsetY:1,density:34,plate:'both',ink:'#ff8457',accent:'#4abdc3'},
  presets:[{name:'日轮套印',params:{motif:'solar',offsetX:12,offsetY:-5}},{name:'双色星芒',params:{motif:'spark',ink:'#f95080',accent:'#629fe0',offsetX:-9}},
    {name:'照片双色网点',params:{motif:'photo',offsetX:1,offsetY:1}}],
  buildScene(p,ctx){
    const scene=sceneFor(ctx), w=scene.width,h=scene.height,s=Math.min(w,h),cx=w/2,cy=h/2;
    const dx=p.offsetX*s/100,dy=p.offsetY*s/100;
    const pathsA:string[]=[],pathsB:string[]=[];
    if(p.motif==='photo'){
      const img=ctx.images.source;
      const ratio=img?img.width/img.height:1;
      const pw=Math.min(w*0.74,h*0.74*ratio),ph=pw/ratio;
      const cell=Math.max(pw,ph)/p.density;
      const cols=Math.max(1,Math.round(pw/cell)), rows=Math.max(1,Math.round(ph/cell));
      for(let j=0;j<rows;j++) for(let i=0;i<cols;i++){
        const u=(i+0.5)/cols,v=(j+0.5)/rows;
        let red=u,blue=v,alpha=1;
        if(img){
          const idx=Math.floor(v*img.gridHeight)*img.gridWidth+Math.floor(u*img.gridWidth);
          red=img.rgb[idx*3]/255; blue=img.rgb[idx*3+2]/255; alpha=img.alpha[idx];
        } else if(Math.hypot(u-0.5,v-0.5)>0.48) continue;
        const x=cx+(u-0.5)*pw,y=cy+(v-0.5)*ph;
        pathsA.push(describeArc(x,y,cell*0.49*Math.sqrt((1-blue)*alpha),0,360));
        pathsB.push(describeArc(x+dx,y+dy,cell*0.49*Math.sqrt((1-red)*alpha),0,360));
      }
    }else if(p.motif==='spark'){
      pathsA.push(fourPointStarPath(cx,cy,s*0.35,s*0.37,0.32));
      pathsB.push(fourPointStarPath(cx+dx,cy+dy,s*0.36,s*0.31,0.42));
    }else{
      pathsA.push(describeArc(cx,cy,s*0.32,0,360));
      // A striped circular plate cut directly into filled horizontal bands.
      const r=s*0.32;
      for(let i=0;i<14;i++){
        const a=-r+i*2*r/14+r*0.018,b=a+r*0.084;
        const xa=Math.sqrt(r*r-a*a),xb=Math.sqrt(r*r-b*b);
        const x=cx+dx,y=cy+dy;
        pathsB.push(`M${fmt(x-xa)} ${fmt(y+a)} H${fmt(x+xa)} L${fmt(x+xb)} ${fmt(y+b)} H${fmt(x-xb)}Z`);
      }
    }
    const first=pathsA.join(' '),second=pathsB.join(' ');
    if(p.plate!=='second') scene.path(first,{fill:p.ink});
    if(p.plate!=='first') scene.path(second,{fill:p.accent});
    if(p.plate==='both'&&first.trim()&&second.trim()){
      const a=hexToRgb(p.ink),b=hexToRgb(p.accent);
      const overlap=rgbToHex(a[0]*b[0]/255,a[1]*b[1]/255,a[2]*b[2]/255);
      scene.path(second,{fill:overlap,clipId:scene.addClipPath('first-ink',first)});
    }
    return scene;
  },
};
