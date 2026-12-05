import { describe, expect, it } from 'vitest';
import example from '../../../TeamCode/robot-config/example.json';
import {
  addDevice,
  devicesOf,
  fromDocument,
  newRobot,
  problems,
  removeDevice,
  renameDevice,
  setDeviceField,
  setDeviceType,
  toDocument,
} from './robotConfig';

/**
 * The builder's model against the real example robot. The test that matters most is the first:
 * opening a file and saving it untouched must write back the same document, every block the page
 * does not draw included.
 */
describe('the robot config model', () => {
  it('round-trips the example robot without losing or reordering anything', () => {
    const state = fromDocument(example);
    expect(toDocument(state)).toEqual(example);
    expect(Object.keys(toDocument(state))).toEqual(Object.keys(example));
    expect(devicesOf(state, 'motor').map((row) => row.name)).toEqual(['FL', 'FR', 'BL', 'BR', 'flywheel']);
    expect(devicesOf(state, 'servo').map((row) => row.name)).toEqual(['intake']);
    expect(devicesOf(state, 'sensor').map((row) => row.name)).toEqual([
      'intakeTouch',
      'intakeColor',
      'frontRange',
      'battery',
    ]);
  });

  it('adds devices with fresh names and fields the loader accepts, and removes them', () => {
    let state = fromDocument(example);
    state = addDevice(state, 'servo');
    state = addDevice(state, 'servo');
    const servos = devicesOf(state, 'servo');
    expect(servos.map((row) => row.name)).toEqual(['intake', 'servo1', 'servo2']);
    expect(servos[1].fields).toEqual({ type: 'positional' });
    expect(problems(state, 'example')).toEqual([]);

    state = removeDevice(state, 'servo', servos[1].id);
    expect(toDocument(state).servos).toEqual({ intake: example.servos.intake, servo2: { type: 'positional' } });
  });

  it('edits a motor field and keeps the rest of its block', () => {
    let state = fromDocument(example);
    const fl = devicesOf(state, 'motor')[0];
    state = setDeviceField(state, 'motor', fl.id, 'rpm', 435);
    expect((toDocument(state).motors as Record<string, unknown>).FL).toEqual({ ...example.motors.FL, rpm: 435 });
  });

  it('carries a launcher with its motor when the motor is renamed, and drops it when deleted', () => {
    let state = fromDocument(example);
    const flywheel = devicesOf(state, 'motor').find((row) => row.name === 'flywheel')!;
    state = renameDevice(state, 'motor', flywheel.id, 'shooter');
    expect(Object.keys(toDocument(state).launchers as object)).toEqual(['shooter']);

    state = removeDevice(state, 'motor', flywheel.id);
    expect(toDocument(state).launchers).toBeUndefined();
  });

  it('gives a sensor the geometry its new type needs when the type changes', () => {
    let state = fromDocument(example);
    const touch = devicesOf(state, 'sensor')[0];
    state = setDeviceType(state, 'sensor', touch.id, 'distance');
    const fields = devicesOf(state, 'sensor')[0].fields;
    expect(fields.type).toBe('distance');
    expect(fields.volume).toBeUndefined();
    expect(fields.maxRangeMetres).toBeGreaterThan(0);
  });

  it('omits optional device sections that are empty, as the hand-written files do', () => {
    const document = toDocument(newRobot());
    expect(Object.keys(document.motors as object)).toEqual(['FL', 'FR', 'BL', 'BR']);
    expect('servos' in document).toBe(false);
    expect('sensors' in document).toBe(false);
  });

  it('names what would stop a save before anything is sent', () => {
    let state = newRobot();
    expect(problems(state, 'my robot')).toEqual([]);
    expect(problems(state, '../x')).toHaveLength(1);
    expect(problems(state, 'field')).toHaveLength(1);

    const fl = devicesOf(state, 'motor')[0];
    state = renameDevice(state, 'motor', fl.id, 'FR');
    expect(problems(state, 'my robot')).toContain('"FR" names 2 devices');

    state = setDeviceField(state, 'motor', fl.id, 'rpm', null);
    expect(problems(state, 'my robot')).toContain('motor "FR": rpm must be a positive number');

    // Names are one namespace across kinds, as hardwareMap.get sees them.
    let clash = addDevice(newRobot(), 'servo');
    clash = renameDevice(clash, 'servo', devicesOf(clash, 'servo')[0].id, 'imu');
    expect(problems(clash, 'x')).toContain('"imu" names 2 devices');
  });

  it('opens a document that would not load, rather than refusing it', () => {
    const state = fromDocument({ version: 1, name: 'half', motors: 'oops' });
    expect(devicesOf(state, 'motor')).toEqual([]);
    expect(problems(state, 'half')).toContain('a robot needs at least one motor');
  });
});
