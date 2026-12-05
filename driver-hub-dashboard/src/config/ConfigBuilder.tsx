import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { activeChip, button, chip, controlLabel, numberInput, railHeading, smallSelect } from '../ui';
import {
  MOTOR_ROLES,
  SENSOR_TYPES,
  SERVO_TYPES,
  addDevice,
  blockName,
  devicesOf,
  fromDocument,
  newRobot,
  problems,
  removeDevice,
  renameDevice,
  setBlockName,
  setDeviceField,
  setDeviceType,
  setTopLevel,
  toDocument,
  type BuilderState,
  type DeviceKind,
  type DeviceRow,
} from './robotConfig';
import type { ConfigRecord, ConfigSetup } from '../protocol';

/**
 * The config builder: create a robot description, or open one from {@code robot-config/} and edit
 * its devices.
 *
 * <p>Devices only, deliberately. Motors, servos and sensors are what change between one build of a
 * robot and the next. A device's name is what an OpMode asks {@code hardwareMap} for, so a
 * misspelling here is the bug a driver hits at INIT. Chassis dimensions and the drivetrain's
 * physics are numbers measured once and edited in the file. The page carries them through
 * untouched, along with every other block it does not draw, so a save never loses them.</p>
 *
 * <p>Nothing is written until {@code save}. The server then runs the simulator's own loader over
 * the document before it replaces the file, and a refusal comes back here with the loader's
 * reason. The robot that INIT builds next is therefore always one that loaded.</p>
 */
export interface ConfigBuilderProps {
  connected: boolean;
  /** Names on the server, and their directory; null before the server has said. */
  configs: { configs: string[]; directory: string } | null;
  loaded: ConfigRecord | null;
  saved: { name: string; path: string } | null;
  error: string | null;
  /** The file the address bar names, or null for a new robot. */
  configName: string | null;
  /**
   * The robot config the server is waiting for before it can simulate anything, or null when it
   * has a robot. While set, a new robot is offered under that name, and the page says why.
   */
  setup?: ConfigSetup | null;
  onOpen: (name: string | null) => void;
  onLoad: (name: string) => void;
  onSave: (name: string, config: unknown) => void;
  /** Reports whether there are edits that no save has written, for the leave-page guard. */
  onDirtyChange: (dirty: boolean) => void;
}

export const ConfigBuilder = memo(function ConfigBuilder({
  connected,
  configs,
  loaded,
  saved,
  error,
  configName,
  setup = null,
  onOpen,
  onLoad,
  onSave,
  onDirtyChange,
}: ConfigBuilderProps) {
  const [state, setState] = useState<BuilderState>(newRobot);
  const [fileName, setFileName] = useState(configName ?? '');
  // The document as last loaded or saved, so "unsaved" means "differs from disk" rather than
  // "someone typed", and typing a value back to what it was clears the mark.
  const [baseline, setBaseline] = useState<string>(() => JSON.stringify(toDocument(state)));
  const pendingSave = useRef<string | null>(null);

  const document = useMemo(() => toDocument(state), [state]);
  const serialised = useMemo(() => JSON.stringify(document), [document]);
  const dirty = serialised !== baseline;
  const issues = useMemo(() => problems(state, fileName), [state, fileName]);

  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  // Leaving the tab is not leaving the page, so this only clears the mark when unmounting.
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  // Ask for the file the address bar names, once per name and once connected.
  useEffect(() => {
    if (connected && configName) onLoad(configName);
  }, [connected, configName, onLoad]);

  // A new-robot address resets the page; a named one waits for its config/data.
  useEffect(() => {
    if (configName !== null) return;
    const fresh = newRobot();
    setState(fresh);
    setFileName('');
    setBaseline(JSON.stringify(toDocument(fresh)));
  }, [configName]);

  // A server waiting for its robot config only starts once that exact file is saved, so a new
  // robot is offered under that name rather than a blank one. Never over a name someone typed.
  const setupName = setup?.name ?? null;
  useEffect(() => {
    if (configName === null && setupName !== null) {
      setFileName((typed) => (typed === '' ? setupName : typed));
    }
  }, [configName, setupName]);

  // Adopt a loaded file, but only the one the address bar asked for. Another browser's load reply
  // never arrives here (replies go to the asker), but a slow reply for a file this page has since
  // moved off would otherwise overwrite the one being edited.
  useEffect(() => {
    if (!loaded || loaded.name !== configName) return;
    const next = fromDocument(loaded.config);
    setState(next);
    setFileName(loaded.name);
    setBaseline(JSON.stringify(toDocument(next)));
  }, [loaded, configName]);

  // A save landed: what was sent is now what is on disk.
  useEffect(() => {
    if (!saved || pendingSave.current === null) return;
    setBaseline(pendingSave.current);
    pendingSave.current = null;
    if (saved.name !== configName) onOpen(saved.name);
  }, [saved, configName, onOpen]);

  useEffect(() => {
    if (error) pendingSave.current = null;
  }, [error]);

  const save = () => {
    pendingSave.current = serialised;
    onSave(fileName, document);
  };

  const confirmDiscard = () =>
    !dirty || window.confirm('This robot has unsaved changes. Discard them?');

  const exists = configs?.configs.includes(fileName) ?? false;
  const overwriting = exists && fileName !== configName;

  return (
    <div style={page}>
      <div style={toolbar}>
        <span style={controlLabel}>ROBOT CONFIG</span>
        <select
          value={configName ?? ''}
          onChange={(event) => {
            if (!confirmDiscard()) return;
            onOpen(event.target.value === '' ? null : event.target.value);
          }}
          style={smallSelect}
          title="Open a robot description from the server's robot-config directory."
        >
          <option value="">new robot</option>
          {configName && !configs?.configs.includes(configName) && (
            <option value={configName}>{configName}</option>
          )}
          {configs?.configs.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <label style={{ ...controlLabel, display: 'flex', alignItems: 'center', gap: 4 }}>
          FILE
          <input
            aria-label="file name"
            value={fileName}
            onChange={(event) => setFileName(event.target.value)}
            placeholder="my-robot"
            style={{ ...numberInput, width: 140 }}
          />
          <span style={{ color: '#5f7a5f' }}>.json</span>
        </label>
        <button
          style={button}
          onClick={save}
          disabled={!connected || issues.length > 0}
          title={
            issues.length > 0
              ? issues.join('\n')
              : 'Checked by the simulator\u2019s own loader, then written to robot-config/. ' +
                'The next INIT of a robot that reads this file drives from it.'
          }
        >
          save
        </button>
        {dirty && <span style={unsavedMark}>unsaved</span>}
        {overwriting && <span style={unsavedMark}>replaces {fileName}.json</span>}
        {!connected && <span style={{ color: '#888' }}>disconnected</span>}
      </div>

      {setup && (
        <div style={warnBar} role="status">
          No robot to simulate yet: {setup.problem}
          {'\n'}Save a robot as &quot;{setup.name}&quot; to start the simulation.
        </div>
      )}
      {error && <div style={errorBar}>{error}</div>}
      {!error && saved && !dirty && saved.name === fileName && (
        <div style={noteBar}>wrote {saved.path} — commit it</div>
      )}
      {issues.length > 0 && (
        <div style={warnBar}>
          {issues.map((issue) => (
            <div key={issue}>{issue}</div>
          ))}
        </div>
      )}

      <div style={body}>
        <section style={card}>
          <div style={railHeading}>robot</div>
          <Field label="name">
            <input
              aria-label="robot name"
              value={typeof state.document.name === 'string' ? state.document.name : ''}
              onChange={(event) => setState((s) => setTopLevel(s, 'name', event.target.value))}
              style={{ ...numberInput, width: 180 }}
            />
          </Field>
          <Field label="imu">
            <input
              aria-label="imu name"
              value={blockName(state, 'imu')}
              onChange={(event) => setState((s) => setBlockName(s, 'imu', event.target.value))}
              style={{ ...numberInput, width: 180 }}
            />
          </Field>
          <Field label="webcam">
            <input
              aria-label="camera name"
              value={blockName(state, 'camera')}
              onChange={(event) => setState((s) => setBlockName(s, 'camera', event.target.value))}
              style={{ ...numberInput, width: 180 }}
            />
          </Field>
          <div style={{ color: '#5f7a5f', marginTop: 8, lineHeight: 1.5 }}>
            Chassis, drivetrain, camera mount{state.document.pinpoint ? ', pinpoint' : ''}
            {state.document.intake ? ', intake' : ''} and launcher numbers are kept as they are in
            the file. Edit them there. The camera can be aimed live from the scene view.
          </div>
        </section>

        <DeviceSection
          kind="motor"
          title="motors"
          rows={devicesOf(state, 'motor')}
          setState={setState}
          launchers={state.document.launchers}
        />
        <DeviceSection kind="servo" title="servos" rows={devicesOf(state, 'servo')} setState={setState} />
        <DeviceSection kind="sensor" title="sensors" rows={devicesOf(state, 'sensor')} setState={setState} />
      </div>
      {configs && (
        <div style={{ color: '#5f7a5f', padding: '6px 16px', fontSize: 11 }}>
          files live in {configs.directory}
        </div>
      )}
    </div>
  );
});

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label style={fieldRow}>
      <span style={fieldLabel}>{label}</span>
      {children}
    </label>
  );
}

type SetState = React.Dispatch<React.SetStateAction<BuilderState>>;

function DeviceSection({
  kind,
  title,
  rows,
  setState,
  launchers,
}: {
  kind: DeviceKind;
  title: string;
  rows: DeviceRow[];
  setState: SetState;
  launchers?: unknown;
}) {
  return (
    <section style={card} aria-label={title}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <span style={{ ...railHeading, margin: 0 }}>{title}</span>
        <button style={chip} onClick={() => setState((s) => addDevice(s, kind))}>
          + add {kind}
        </button>
      </div>
      {rows.length === 0 && <div style={{ color: '#555' }}>none</div>}
      {rows.map((row) => (
        <DeviceEditor
          key={row.id}
          kind={kind}
          row={row}
          setState={setState}
          launcher={
            kind === 'motor' &&
            typeof launchers === 'object' &&
            launchers !== null &&
            row.name in launchers
          }
        />
      ))}
    </section>
  );
}

function DeviceEditor({
  kind,
  row,
  setState,
  launcher,
}: {
  kind: DeviceKind;
  row: DeviceRow;
  setState: SetState;
  launcher: boolean;
}) {
  const set = (field: string, value: unknown) =>
    setState((s) => setDeviceField(s, kind, row.id, field, value));
  const type = typeof row.fields.type === 'string' ? row.fields.type : '';
  return (
    <div style={deviceRow} data-device={row.name}>
      <input
        aria-label={`${kind} name`}
        value={row.name}
        onChange={(event) => setState((s) => renameDevice(s, kind, row.id, event.target.value))}
        style={{ ...numberInput, width: 110 }}
        title="The name the OpMode passes to hardwareMap.get."
      />
      {kind === 'motor' && (
        <>
          <select
            aria-label="role"
            value={String(row.fields.role ?? '')}
            onChange={(event) => set('role', event.target.value)}
            style={smallSelect}
            title="What the drive model does with it. Anything but a wheel is left to the OpMode."
          >
            {[...MOTOR_ROLES, ...(MOTOR_ROLES.includes(row.fields.role as never) ? [] : [String(row.fields.role ?? '')])].map(
              (role) => (
                <option key={role} value={role}>
                  {role || '(none)'}
                </option>
              ),
            )}
          </select>
          <NumberField label="rpm" value={row.fields.rpm} onChange={(v) => set('rpm', v)} />
          <NumberField
            label="ticks/rev"
            value={row.fields.ticksPerRevolution}
            onChange={(v) => set('ticksPerRevolution', v)}
          />
          <button
            style={row.fields.mirrored === true ? activeChip : chip}
            onClick={() => set('mirrored', row.fields.mirrored !== true)}
            title={
              'Bolted on facing the other way, so positive power drives its wheel backwards. ' +
              'A fact about the robot, not the REVERSE an OpMode sets to compensate.'
            }
          >
            mirrored
          </button>
          {launcher && <span style={{ color: '#5f7a5f' }}>spins a launcher</span>}
        </>
      )}
      {kind === 'servo' && (
        <>
          <select
            aria-label="servo type"
            value={type}
            onChange={(event) => setState((s) => setDeviceType(s, kind, row.id, event.target.value))}
            style={smallSelect}
          >
            {SERVO_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          {row.fields.sweep !== undefined && (
            <NumberField
              label="surface m/s"
              value={row.fields.surfaceMetresPerSecond}
              onChange={(v) => set('surfaceMetresPerSecond', v)}
            />
          )}
        </>
      )}
      {kind === 'sensor' && (
        <>
          <select
            aria-label="sensor type"
            value={type}
            onChange={(event) => setState((s) => setDeviceType(s, kind, row.id, event.target.value))}
            style={smallSelect}
          >
            {SENSOR_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          {type === 'distance' && (
            <NumberField
              label="range m"
              value={row.fields.maxRangeMetres}
              onChange={(v) => set('maxRangeMetres', v)}
            />
          )}
        </>
      )}
      <button
        style={{ ...chip, marginLeft: 'auto' }}
        onClick={() => setState((s) => removeDevice(s, kind, row.id))}
        aria-label={`remove ${row.name}`}
      >
        remove
      </button>
    </div>
  );
}

/**
 * A number input that lets a person type through states that are not numbers yet ("", "-", "3.")
 * and hands the document a number once there is one. An empty box is sent as null, which the page's
 * own check and the loader both refuse, rather than as a silent zero.
 */
function NumberField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: unknown;
  onChange: (value: number | null) => void;
}) {
  const [text, setText] = useState(typeof value === 'number' ? String(value) : '');
  useEffect(() => {
    // Follow outside changes (a file loaded) without fighting the person typing "3." into "3".
    if (typeof value === 'number' && Number(text) !== value) setText(String(value));
    if (value === null || value === undefined) setText((t) => (t.trim() === '' ? t : ''));
  }, [value]);
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 3, color: '#5f7a5f', fontSize: 11 }}>
      {label}
      <input
        aria-label={label}
        inputMode="decimal"
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          const parsed = event.target.value.trim() === '' ? null : Number(event.target.value);
          onChange(parsed === null || Number.isNaN(parsed) ? null : parsed);
        }}
        style={numberInput}
      />
    </label>
  );
}

const page: React.CSSProperties = { flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 };

const toolbar: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '5px 12px',
  borderBottom: '1px solid #1e2a1e',
  fontSize: 12,
};

const body: React.CSSProperties = {
  flex: 1,
  overflowY: 'auto',
  padding: 16,
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(460px, 1fr))',
  gap: 12,
  alignContent: 'start',
  fontSize: 12,
};

const card: React.CSSProperties = {
  border: '1px solid #1e2a1e',
  padding: 12,
  background: '#0d1410',
};

const deviceRow: React.CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 6,
  marginBottom: 6,
  color: '#9fd89f',
};

const fieldRow: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 };

const fieldLabel: React.CSSProperties = { ...controlLabel, width: 60 };

const unsavedMark: React.CSSProperties = { color: '#d8d84a', fontSize: 11 };

const errorBar: React.CSSProperties = {
  background: '#2a1313',
  color: '#ff9f9f',
  padding: '6px 12px',
  fontSize: 12,
  whiteSpace: 'pre-wrap',
};

const warnBar: React.CSSProperties = {
  background: '#26240f',
  color: '#e8e08a',
  padding: '6px 12px',
  fontSize: 12,
  whiteSpace: 'pre-wrap',
};

const noteBar: React.CSSProperties = { color: '#7fbf7f', padding: '6px 12px', fontSize: 12 };

