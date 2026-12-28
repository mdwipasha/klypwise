import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Play, Scissors } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';
import { Button } from '../ui/Button';
import { Checkbox } from '../ui/Checkbox';
import { IconButton } from '../ui/IconButton';
import { Input } from '../ui/Input';
import { Kbd } from '../ui/Kbd';
import { Select } from '../ui/Select';
import { Slider } from '../ui/Slider';
import { Switch } from '../ui/Switch';
import { TimecodeInput } from '../ui/TimecodeInput';

describe('UI Primitives Batch 1 (keyboard, states, focus, accessibility)', () => {
  it('Button supports variants, loading, disabled, and Enter/Space keyboard activation', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <div>
        <Button variant="primary" size="38" onClick={onClick} leftIcon={<Play size={16} />}>
          Ekspor
        </Button>
        <Button variant="danger" loading>
          Proses
        </Button>
        <Button variant="ghost" disabled onClick={onClick}>
          Nonaktif
        </Button>
      </div>
    );

    const primary = screen.getByRole('button', { name: 'Ekspor' });
    expect(primary).toHaveAttribute('data-variant', 'primary');
    expect(primary).toHaveAttribute('data-size', '38');

    primary.focus();
    expect(primary).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onClick).toHaveBeenCalledTimes(1);

    const busy = screen.getByRole('button', { name: 'Proses' });
    expect(busy).toBeDisabled();
    expect(busy).toHaveAttribute('aria-busy', 'true');

    const disabledBtn = screen.getByRole('button', { name: 'Nonaktif' });
    expect(disabledBtn).toBeDisabled();
  });

  it('IconButton enforces accessible label and tooltip/shortcut metadata', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <IconButton
        label="Potong klip"
        shortcut="I"
        icon={<Scissors size={16} />}
        onClick={onClick}
      />
    );

    const btn = screen.getByRole('button', { name: 'Potong klip' });
    expect(btn).toHaveAttribute('title', 'Potong klip (I)');
    btn.focus();
    await user.keyboard(' ');
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('Input links label, hint, error aria attributes and respects disabled', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <div>
        <Input label="URL YouTube" hint="Tempel link video" value="" onChange={onChange} />
        <Input label="Path" error="Format salah" defaultValue="x" disabled />
      </div>
    );

    const urlInput = screen.getByLabelText('URL YouTube');
    await user.type(urlInput, 'https://youtu.be/abc');
    expect(onChange).toHaveBeenCalled();

    const errInput = screen.getByLabelText('Path');
    expect(errInput).toBeDisabled();
    expect(errInput).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('Format salah');
  });

  it('TimecodeInput parses, nudges with ArrowUp/Down & Shift, and shows localized validation error', async () => {
    const user = userEvent.setup();
    const onChangeSeconds = vi.fn();
    render(
      <TimecodeInput
        label="Mulai"
        valueSeconds={339.6}
        minSeconds={0}
        maxSeconds={600}
        onChangeSeconds={onChangeSeconds}
        locale="id"
      />
    );

    const input = screen.getByLabelText('Mulai') as HTMLInputElement;
    expect(input.value).toBe('00:05:39.6');

    input.focus();
    await user.keyboard('{ArrowUp}');
    expect(onChangeSeconds).toHaveBeenLastCalledWith(340.6);

    await user.keyboard('{Shift>}{ArrowDown}{/Shift}');
    expect(onChangeSeconds).toHaveBeenLastCalledWith(335.6);

    await user.clear(input);
    await user.type(input, '62:03');
    await user.keyboard('{Enter}');
    expect(screen.getByRole('alert')).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, '120.5');
    await user.keyboard('{Enter}');
    expect(onChangeSeconds).toHaveBeenLastCalledWith(120.5);
  });

  it('Select, Slider, Switch, Checkbox, and Kbd respond to keyboard interaction cleanly', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const onSlide = vi.fn();
    const onSwitch = vi.fn();
    const onCheck = vi.fn();

    render(
      <div>
        <Select
          label="Font"
          value="Poppins"
          onChange={(e) => onSelect(e.target.value)}
          options={[
            { value: 'Poppins', label: 'Poppins' },
            { value: 'Inter', label: 'Inter' },
          ]}
        />
        <Slider label="Ukuran" value={40} min={20} max={80} step={2} onChange={onSlide} />
        <Switch label="Auto caption" checked={false} onCheckedChange={onSwitch} />
        <Checkbox
          label="Tampilkan overlay"
          checked={false}
          indeterminate
          onCheckedChange={onCheck}
        />
        <Kbd>Ctrl K</Kbd>
      </div>
    );

    await user.selectOptions(screen.getByLabelText('Font'), 'Inter');
    expect(onSelect).toHaveBeenCalledWith('Inter');

    const slider = screen.getByLabelText('Ukuran');
    fireEvent.change(slider, { target: { value: '48' } });
    expect(onSlide).toHaveBeenCalledWith(48);

    const sw = screen.getByRole('switch', { name: 'Auto caption' });
    expect(sw).toHaveAttribute('aria-checked', 'false');
    sw.focus();
    await user.keyboard(' ');
    expect(onSwitch).toHaveBeenCalledWith(true);

    const cb = screen.getByRole('checkbox', { name: 'Tampilkan overlay' }) as HTMLInputElement;
    expect(cb.indeterminate).toBe(true);
    cb.focus();
    await user.keyboard(' ');
    expect(onCheck).toHaveBeenCalledWith(true);

    expect(screen.getByText('Ctrl K').tagName).toBe('KBD');
  });
});
