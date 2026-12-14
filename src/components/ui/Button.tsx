import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'accent' | 'outline' | 'ghost';
type ButtonSize = 'sm' | 'md' | 'lg';

interface BaseProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: ReactNode;
  className?: string;
}

type ActionButtonProps = BaseProps &
  ButtonHTMLAttributes<HTMLButtonElement> & {
    href?: undefined;
  };

type LinkButtonProps = BaseProps &
  AnchorHTMLAttributes<HTMLAnchorElement> & {
    href: string;
  };

export type ButtonProps = ActionButtonProps | LinkButtonProps;

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[#205A3E] text-white border border-[#205A3E] hover:bg-[#184730] hover:border-[#184730]',
  secondary:
    'bg-[#39865F] text-white border border-[#39865F] hover:bg-[#2E6F4E] hover:border-[#2E6F4E]',
  accent:
    'bg-[#ED2637] text-white border border-[#ED2637] hover:bg-[#D01D2D] hover:border-[#D01D2D]',
  outline:
    'bg-white text-[#17231E] border border-[#C3D2C8] hover:border-[#205A3E] hover:bg-[#F3F7F4]',
  ghost:
    'bg-transparent text-[#205A3E] border border-transparent hover:bg-[#E6EFE9]',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[40px] px-4 py-2 text-sm',
  md: 'min-h-[44px] px-5 py-2.5 text-sm',
  lg: 'min-h-[48px] px-6 py-3 text-base',
};

export function Button(props: ButtonProps) {
  const {
    variant = 'primary',
    size = 'md',
    children,
    className = '',
    ...rest
  } = props;

  const baseClasses =
    'inline-flex items-center justify-center gap-2 rounded-[var(--radius-control)] font-medium whitespace-nowrap shrink-0 transition-colors duration-150 ease-out cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
  const combinedClasses = `${baseClasses} ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`;

  if ('href' in props && props.href !== undefined) {
    const anchorProps = rest as AnchorHTMLAttributes<HTMLAnchorElement>;
    return (
      <a className={combinedClasses} {...anchorProps}>
        {children}
      </a>
    );
  }

  const buttonProps = rest as ButtonHTMLAttributes<HTMLButtonElement>;
  return (
    <button
      type={buttonProps.type ?? 'button'}
      className={combinedClasses}
      {...buttonProps}
    >
      {children}
    </button>
  );
}
