// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import example from '../../../TeamCode/robot-config/example.json';
import { ConfigBuilder, type ConfigBuilderProps } from './ConfigBuilder';

/**
 * The builder, rendered, driven the way a person drives it: by the controls. The socket is
 * replaced by the props the dashboard hook would pass, so what is asserted is what the page sends
 * on save and what it shows after a reload.
 */
declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const host = document.createElement('div');
document.body.append(host);
const root = createRoot(host);

afterEach(() => {
  act(() => root.render(null));
});

function props(overrides: Partial<ConfigBuilderProps> = {}): ConfigBuilderProps {
  return {
    connected: true,
    configs: { configs: ['example'], directory: '/team/robot-config' },
    loaded: null,
    saved: null,
    error: null,
    configName: null,
    onOpen: vi.fn(),
    onLoad: vi.fn(),
    onSave: vi.fn(),
    onDirtyChange: vi.fn(),
    ...overrides,
  };
}

function show(p: ConfigBuilderProps): void {
  act(() => root.render(<ConfigBuilder {...p} />));
}

function section(title: string): HTMLElement {
  return host.querySelector(`section[aria-label="${title}"]`) as HTMLElement;
}

function buttonIn(scope: ParentNode, text: string): HTMLButtonElement {
  const found = [...scope.querySelectorAll('button')].find((b) => b.textContent === text);
  if (!found) throw new Error(`no button "${text}"`);
  return found;
}

/** Types into a React-controlled input, which ignores a bare .value assignment. */
function type(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function click(element: HTMLElement): void {
  act(() => element.click());
}

describe('the config builder', () => {
  it('asks for the file the address names, and shows its devices once it arrives', () => {
    const p = props({ configName: 'example' });
    show(p);
    expect(p.onLoad).toHaveBeenCalledWith('example');

    show({ ...p, loaded: { name: 'example', config: example } });
    const motors = [...section('motors').querySelectorAll<HTMLInputElement>('input[aria-label="motor name"]')];
    expect(motors.map((input) => input.value)).toEqual(['FL', 'FR', 'BL', 'BR', 'flywheel']);
    expect(host.textContent).not.toContain('unsaved');
  });

  it('adds, edits and removes devices, and saves exactly the edited document', () => {
    const p = props({ configName: 'example', loaded: { name: 'example', config: example } });
    show(p);

    click(buttonIn(section('servos'), '+ add servo'));
    const servoNames = section('servos').querySelectorAll<HTMLInputElement>('input[aria-label="servo name"]');
    type(servoNames[1], 'claw');

    const rpm = section('motors').querySelector<HTMLInputElement>('input[aria-label="rpm"]')!;
    type(rpm, '435');

    click(section('sensors').querySelector<HTMLButtonElement>('button[aria-label="remove battery"]')!);

    expect(host.textContent).toContain('unsaved');
    expect(p.onDirtyChange).toHaveBeenLastCalledWith(true);

    click(buttonIn(host, 'save'));
    expect(p.onSave).toHaveBeenCalledTimes(1);
    const [name, saved] = (p.onSave as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(name).toBe('example');
    expect(saved.servos).toEqual({ intake: example.servos.intake, claw: { type: 'positional' } });
    expect(saved.motors.FL.rpm).toBe(435);
    expect(Object.keys(saved.sensors)).toEqual(['intakeTouch', 'intakeColor', 'frontRange']);
    // Everything the page does not draw went back as it came.
    expect(saved.chassis).toEqual(example.chassis);
    expect(saved.launchers).toEqual(example.launchers);
    expect(saved.camera).toEqual(example.camera);

    // The server answers; the page is clean and says what to commit.
    show({ ...p, saved: { name: 'example', path: '/team/robot-config/example.json' } });
    expect(host.textContent).not.toContain('unsaved');
    expect(host.textContent).toContain('wrote /team/robot-config/example.json');
  });

  it('reloads a saved config into the page as it was saved', () => {
    // Save from one page...
    const first = props({ configName: 'example', loaded: { name: 'example', config: example } });
    show(first);
    click(buttonIn(section('motors'), '+ add motor'));
    click(buttonIn(host, 'save'));
    const written = (first.onSave as ReturnType<typeof vi.fn>).mock.calls[0][1];
    act(() => root.render(null));

    // ...and open it fresh, as a reload would.
    show(props({ configName: 'example', loaded: { name: 'example', config: written } }));
    const motors = [...section('motors').querySelectorAll<HTMLInputElement>('input[aria-label="motor name"]')];
    expect(motors.map((input) => input.value)).toEqual(['FL', 'FR', 'BL', 'BR', 'flywheel', 'motor1']);
    expect(host.textContent).not.toContain('unsaved');
  });

  it('holds save back while a device name is blank or taken, and says why', () => {
    show(props({ configName: 'example', loaded: { name: 'example', config: example } }));
    const fr = section('motors').querySelectorAll<HTMLInputElement>('input[aria-label="motor name"]')[1];
    type(fr, 'FL');
    expect(buttonIn(host, 'save').disabled).toBe(true);
    expect(host.textContent).toContain('"FL" names 2 devices');
  });

  it('shows the loader\'s refusal and keeps the edits', () => {
    const p = props({ configName: 'example', loaded: { name: 'example', config: example } });
    show(p);
    click(buttonIn(section('servos'), '+ add servo'));
    click(buttonIn(host, 'save'));
    show({ ...p, error: 'IllegalArgumentException: not saved, "example" would not load: bad' });
    expect(host.textContent).toContain('would not load: bad');
    expect(host.textContent).toContain('unsaved');
  });

  it('starts a new robot with a drivetrain and asks for a file name before saving', () => {
    const p = props();
    show(p);
    expect(buttonIn(host, 'save').disabled).toBe(true);
    type(host.querySelector<HTMLInputElement>('input[aria-label="file name"]')!, 'practice bot');
    click(buttonIn(host, 'save'));
    expect((p.onSave as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe('practice bot');
    show({ ...p, saved: { name: 'practice bot', path: '/team/robot-config/practice bot.json' } });
    // The address follows the file that now exists, so a reload reopens it.
    expect(p.onOpen).toHaveBeenCalledWith('practice bot');
  });

  it('offers a new robot under the name a waiting server needs, and says why it is here', () => {
    const setup = { name: 'example', problem: 'no robot configuration at /t/robot-config/example.json' };
    const p = props({ configs: { configs: [], directory: '/t/robot-config' }, setup });
    show(p);
    const file = host.querySelector<HTMLInputElement>('input[aria-label="file name"]')!;
    expect(file.value).toBe('example');
    expect(host.querySelector('[role="status"]')?.textContent).toContain(setup.problem);
    expect(host.querySelector('[role="status"]')?.textContent).toContain('"example"');

    click(buttonIn(host, 'save'));
    expect(p.onSave).toHaveBeenCalledWith('example', expect.objectContaining({ version: 1 }));
  });

  it('does not overwrite a name someone typed, and says nothing once the server has a robot', () => {
    const setup = { name: 'example', problem: 'gone' };
    const p = props({ setup });
    show(p);
    const file = host.querySelector<HTMLInputElement>('input[aria-label="file name"]')!;
    type(file, 'comp');
    show({ ...p, setup: { ...setup } });
    expect(file.value).toBe('comp');

    show({ ...p, setup: null });
    expect(host.querySelector('[role="status"]')).toBeNull();
  });
});
