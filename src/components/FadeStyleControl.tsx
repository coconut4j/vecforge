const styles = [
  ['mask', '整体羽化', '整幅图共用一个渐变。'],
  ['itemGradient', '逐个渐变', '每条线、每个点或独立图形内部各自渐变。'],
  ['itemAlpha', '图元渐隐', '按位置调整每个图元的整体透明度。'],
  ['dither', '稀疏消散', '按位置逐渐减少图元数量。'],
];

export function FadeStyleControl({ params, onChange }: {
  params: Record<string, any>;
  onChange: (key: string, value: string) => void;
}) {
  const render = params._fadeRender ?? 'mask';
  const linear = params._fadeMode === 'linear';
  const direction = params._fadeItemDirection ?? 'reverse';
  const choices = linear
    ? [['reverse', '由淡到浓'], ['forward', '由浓到淡'], ['angle', '自定角度']]
    : [['reverse', '跟随图形'], ['angle', '自定角度']];
  const button = (active: boolean) =>
    'flex-1 py-1 rounded text-[11px] font-medium cursor-pointer ' +
    (active ? 'bg-sky-500/25 text-sky-200' : 'text-zinc-400 hover:text-zinc-200');
  return (
    <div className="space-y-1.5">
      <div className="flex gap-1 p-0.5 rounded-lg bg-zinc-950 border border-zinc-800">
        {styles.map(([id, label]) => (
          <button key={id} type="button" className={button(render === id)}
            onClick={() => onChange('_fadeRender', id)}>{label}</button>
        ))}
      </div>
      <p className="text-[11px] text-zinc-400">{styles.find(([id]) => id === render)?.[2]}</p>
      {render === 'itemGradient' && (linear || params._fadeMode === 'bilateral') && (
        <div className="flex gap-1 bg-zinc-950 rounded-lg p-0.5">
          {choices.map(([id, label]) => (
            <button key={id} type="button"
              className={button(id === direction || (!linear && id === 'reverse' && direction === 'forward'))}
              onClick={() => onChange('_fadeItemDirection', id)}>{label}</button>
          ))}
        </div>
      )}
    </div>
  );
}
