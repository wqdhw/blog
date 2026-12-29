/** 居中的区块标题：手写体小点缀 + 衬线标题 + 一行副标题。 */
export function SectionHeading({
  title,
  subtitle,
  script,
}: {
  title: string;
  subtitle?: string;
  /** 标题上方的小字（手写体） */
  script?: string;
}) {
  return (
    <div className="section-heading mb-8 text-center sm:mb-10">
      {script && <div className="font-script text-2xl text-accent">{script}</div>}
      <h2 className="font-serif text-3xl font-bold tracking-tight sm:text-4xl">{title}</h2>
      {subtitle && <p className="mt-3 text-sm text-muted sm:text-base">{subtitle}</p>}
    </div>
  );
}
