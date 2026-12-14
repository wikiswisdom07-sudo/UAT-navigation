interface SectionHeaderProps {
  kicker: string;
  title: string;
  description?: string;
  align?: 'left' | 'center';
}

export function SectionHeader({
  kicker,
  title,
  description,
  align = 'left',
}: SectionHeaderProps) {
  const alignmentClasses =
    align === 'center' ? 'mx-auto text-center items-center' : 'text-left items-start';

  return (
    <div className={`flex flex-col gap-2.5 max-w-2xl ${alignmentClasses}`}>
      <p className="text-sm font-semibold text-[#39865F]">{kicker}</p>
      <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#17231E] leading-[1.2]">
        {title}
      </h2>
      {description ? (
        <p className="text-base text-[#43554D] leading-relaxed">{description}</p>
      ) : null}
    </div>
  );
}
