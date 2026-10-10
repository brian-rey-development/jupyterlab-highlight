import React from 'react';
import { Classes } from './constants';

export type ButtonId =
  | 'edit'
  | 'remove'
  | 'copy'
  | 'save'
  | 'cancel'
  | 'keep'
  | 'discard'
  | 'delete';

export interface IButtonSpec {
  readonly id: ButtonId;
  readonly label: string;
  readonly name?: string;
  readonly disabled?: boolean;
  readonly buttonRef?: React.Ref<HTMLButtonElement>;
  onClick(): void;
}

function SpecButton(spec: IButtonSpec): React.ReactElement {
  return (
    <button
      ref={spec.buttonRef}
      type="button"
      aria-label={spec.name}
      disabled={spec.disabled}
      onClick={spec.onClick}
    >
      {spec.label}
    </button>
  );
}

export function ButtonRow({
  buttons
}: {
  buttons: readonly IButtonSpec[];
}): React.ReactElement {
  return (
    <div className={Classes.panelButtons}>
      {buttons.map(spec => (
        <SpecButton key={spec.id} {...spec} />
      ))}
    </div>
  );
}

interface IChipProps {
  readonly label: string;
  readonly pressed: boolean;
  onClick(): void;
}

export function Chip({
  label,
  pressed,
  onClick
}: IChipProps): React.ReactElement {
  return (
    <button
      type="button"
      className={Classes.panelChip}
      aria-pressed={pressed}
      onClick={onClick}
    >
      {label}
    </button>
  );
}
