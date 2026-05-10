/**
 * Smoke tests for the UI primitives. Goal: catch regressions in the
 * common public surface — render, props honoured, callbacks fire — not
 * to exhaustively cover every variant.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent, screen } from '@testing-library/preact';
import {
  UIButton,
  UIToggle,
  UIField,
  UISegmented,
  UIModal,
  UIPanel,
  UIPanelLabel,
  UISectionTitle,
} from './UI';

describe('UIButton', () => {
  it('renders children and fires onClick', () => {
    const onClick = vi.fn();
    render(<UIButton onClick={onClick}>Click me</UIButton>);
    const btn = screen.getByText('Click me');
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('renders disabled attribute when disabled', () => {
    render(<UIButton disabled>Click</UIButton>);
    const btn = screen.getByText('Click').closest('button')!;
    expect(btn).toBeDisabled();
  });

  it('reflects active state via accent fill', () => {
    const { container } = render(<UIButton active>X</UIButton>);
    const btn = container.querySelector('button')!;
    // Active uses --accent-dim background.
    expect(btn.style.background).toContain('accent-dim');
  });
});

describe('UIToggle', () => {
  it('renders with role="switch" and aria-checked reflecting `checked`', () => {
    render(<UIToggle checked={true} onChange={() => {}} />);
    const sw = screen.getByRole('switch');
    expect(sw).toHaveAttribute('aria-checked', 'true');
  });

  it('calls onChange with the next value', () => {
    const onChange = vi.fn();
    render(<UIToggle checked={false} onChange={onChange} />);
    fireEvent.click(screen.getByRole('switch'));
    expect(onChange).toHaveBeenCalledWith(true);
  });
});

describe('UIField', () => {
  it('renders label and child control', () => {
    render(
      <UIField label="Format">
        <span data-testid="control">x</span>
      </UIField>
    );
    expect(screen.getByText('Format')).toBeInTheDocument();
    expect(screen.getByTestId('control')).toBeInTheDocument();
  });
});

describe('UISegmented', () => {
  const opts = [
    { id: 'a' as const, label: 'A' },
    { id: 'b' as const, label: 'B' },
    { id: 'c' as const, label: 'C', disabled: true },
  ];

  it('renders all options', () => {
    render(<UISegmented options={opts} value="a" onChange={() => {}} />);
    expect(screen.getByText('A')).toBeInTheDocument();
    expect(screen.getByText('B')).toBeInTheDocument();
    expect(screen.getByText('C')).toBeInTheDocument();
  });

  it('marks the disabled option as non-interactive and skips its callback', () => {
    const onChange = vi.fn();
    render(<UISegmented options={opts} value="a" onChange={onChange} />);
    const c = screen.getByText('C').closest('button')!;
    expect(c).toBeDisabled();
    fireEvent.click(c);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('fires onChange for an enabled option', () => {
    const onChange = vi.fn();
    render(<UISegmented options={opts} value="a" onChange={onChange} />);
    fireEvent.click(screen.getByText('B'));
    expect(onChange).toHaveBeenCalledWith('b');
  });
});

describe('UIModal', () => {
  it('renders title and children', () => {
    render(
      <UIModal onClose={() => {}} title="Hello">
        <span>body</span>
      </UIModal>
    );
    expect(screen.getByText('Hello')).toBeInTheDocument();
    expect(screen.getByText('body')).toBeInTheDocument();
  });

  it('calls onClose on backdrop click', () => {
    const onClose = vi.fn();
    const { container } = render(
      <UIModal onClose={onClose} title="Modal">
        <span>body</span>
      </UIModal>
    );
    const backdrop = container.querySelector('.modal-backdrop')!;
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalled();
  });

  it('does not close when clicking inside the panel', () => {
    const onClose = vi.fn();
    render(
      <UIModal onClose={onClose} title="Modal">
        <span>body</span>
      </UIModal>
    );
    fireEvent.click(screen.getByText('body'));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('calls onClose when Escape is pressed (escClose default true)', () => {
    const onClose = vi.fn();
    render(
      <UIModal onClose={onClose} title="Modal">
        <span>body</span>
      </UIModal>
    );
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });

  it('skips Escape close when escClose is false', () => {
    const onClose = vi.fn();
    render(
      <UIModal onClose={onClose} title="Modal" escClose={false}>
        <span>body</span>
      </UIModal>
    );
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });

  // The `showCloseButton` variant renders an iconoir `<Xmark>` SVG inside
  // the close button. Iconoir passes a `style` object through to the SVG
  // root that jsdom's stricter XML-attribute parser rejects with a
  // `QName production` error — a third-party rendering quirk, not a
  // primitive bug. Skipping until iconoir-react is upgraded or replaced.
  it.skip('renders a header bar with the title when showCloseButton is set', () => {});
});

describe('UIPanel + UIPanelLabel + UISectionTitle', () => {
  it('UIPanel renders children', () => {
    render(
      <UIPanel>
        <span>x</span>
      </UIPanel>
    );
    expect(screen.getByText('x')).toBeInTheDocument();
  });

  it('UIPanelLabel renders content', () => {
    render(<UIPanelLabel>Name</UIPanelLabel>);
    expect(screen.getByText('Name')).toBeInTheDocument();
  });

  it('UISectionTitle renders content', () => {
    render(<UISectionTitle title="Appearance" />);
    expect(screen.getByText('Appearance')).toBeInTheDocument();
  });
});
