// Только для разработки: все анимации на одной странице (#gallery), карточка (#card).
import { ALL_ANIMS } from '../logic/poses';
import { Athlete } from './Athlete';
import { ExerciseSheet } from './ExerciseSheet';

export function Gallery() {
  if (location.hash === '#card') return <ExerciseSheet ex="push" step={2} onClose={() => {}} />;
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
