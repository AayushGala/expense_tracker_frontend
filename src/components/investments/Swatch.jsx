/** The colour of a bucket, beside its name. */
export default function Swatch({ color }) {
  return <span aria-hidden="true" className="inline-block h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: color }} />;
}
