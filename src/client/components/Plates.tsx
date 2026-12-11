/** A number hung on the board, one plate per digit. A changed digit swings into place. */
export function Plates({ value, className = '' }: { value: number | string; className?: string }) {
  const text = typeof value === 'number' ? value.toLocaleString('en-US') : value;
  return (
    <span className={`plates ${className}`} role="img" aria-label={text}>
      {[...text].map((char, i) =>
        /\d/.test(char) ? (
          // Keyed by the digit too, so only plates that change are re-hung.
          <span key={`${text.length - i}-${char}`} className="plate" aria-hidden="true">{char}</span>
        ) : (
          <span key={`${text.length - i}${char}`} className="plate-gap" aria-hidden="true">{char}</span>
        ),
      )}
    </span>
  );
}
