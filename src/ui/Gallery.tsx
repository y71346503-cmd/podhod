// Только для разработки: все анимации на одной странице (#gallery), карточка (#card).
import { ALL_ANIMS, type AnimId } from '../logic/poses';
import { Athlete } from './Athlete';
import { ExerciseSheet } from './ExerciseSheet';

export function Gallery() {
  if (location.hash === '#shots') {
    void import('../three/stage').then((m) => m.open());
    return <div id="shots" style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }} />;
  }
  if (location.hash === '#card') return <ExerciseSheet ex="push" step={2} onClose={() => {}} />;
  const one = /^#one=(\w+)/.exec(location.hash);
  if (one)
    return (
      <div className="one">
        <style>{'.one .athlete{aspect-ratio:4/5}'}</style>
        <Athlete id={one[1] as AnimId} still={location.hash.endsWith(',still')} />
      </div>
    );
  return (
    <div className="screen" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
      {ALL_ANIMS.map((id) => (
        <div key={id}>
          <Athlete id={id} />
          <p className="small">{id}</p>
        </div>
      ))}
    </div>
  );
}
