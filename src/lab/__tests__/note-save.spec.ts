import { describe, expect, it } from 'vitest';
import { RenderedHosts } from '../hosts';
import { resolveLive } from '../note-save';
import { touchedMark } from '../note-route';
import { ICapture } from '../selection';
import { ISegment, textSegment } from '../segments';
import { fakeAdapter, fakeSource, IFakeSource } from './fakes';
import { NOTED, NOTED_HTML, renderedDoc } from './ui-fixtures';

const hosts = new RenderedHosts(() => undefined);

function snapshot(source: IFakeSource): ISegment {
  return { ...textSegment(source, hosts), touched: [0] };
}

describe('resolveLive', () => {
  it('keeps the snapshot while the source is unchanged', () => {
    const source = fakeSource(NOTED);
    const segment = snapshot(source);
    expect(resolveLive(hosts, segment, 0)?.segment).toBe(segment);
  });

  it('finds the same highlight again after an edit above it', () => {
    const source = fakeSource(NOTED);
    const segment = snapshot(source);
    source.value = `intro\n\n${NOTED}`;
    const live = resolveLive(hosts, segment, 0);
    expect(live?.segment.text).toBe(source.value);
    expect(live?.segment.touched).toEqual([0]);
    expect(live?.index).toBe(0);
  });

  it('refuses when the highlight at that ordinal has other text', () => {
    const source = fakeSource(NOTED);
    const segment = snapshot(source);
    source.value = NOTED.replace('==a==', '==b==');
    expect(resolveLive(hosts, segment, 0)).toBeNull();
  });

  it('refuses when the highlight is gone or the source is', () => {
    const source = fakeSource(NOTED);
    const segment = snapshot(source);
    source.value = 'nothing left';
    expect(resolveLive(hosts, segment, 0)).toBeNull();
    source.value = NOTED.replace('plain', 'other');
    source.alive = false;
    expect(resolveLive(hosts, segment, 0)).toBeNull();
  });
});

describe('resolveLive with repeated texts', () => {
  const TWICE = 'one ==foo== two ==foo== three';

  function liveAfter(before: string, after: string, index: number) {
    const source = fakeSource(before);
    const segment = { ...textSegment(source, hosts), touched: [index] };
    source.value = after;
    return resolveLive(hosts, segment, index);
  }

  it('refuses the second foo when a highlight was added above it', () => {
    expect(liveAfter(TWICE, `==new== ${TWICE}`, 1)).toBeNull();
  });

  it('refuses the second foo when the first one was removed', () => {
    expect(liveAfter(TWICE, 'one foo two ==foo== three', 1)).toBeNull();
  });

  it('refuses the first foo when a highlight was added above it', () => {
    expect(liveAfter(TWICE, `==new== ${TWICE}`, 0)).toBeNull();
  });

  it('keeps the second foo when only text around it changed', () => {
    const live = liveAfter(TWICE, `intro. ${TWICE} and more`, 1);
    expect(live?.index).toBe(1);
    expect(live?.segment.touched).toEqual([1]);
  });

  it('keeps the first foo when the second one was removed', () => {
    expect(liveAfter(TWICE, 'one ==foo== two foo three', 0)?.index).toBe(0);
  });

  it('refuses when the highlights before it changed their text', () => {
    expect(
      liveAfter(TWICE, TWICE.replace('==foo== two', '==bar== two'), 1)
    ).toBeNull();
  });
});

describe('touchedMark', () => {
  it('returns the rendered mark of the touched highlight', () => {
    const doc = renderedDoc(NOTED, NOTED_HTML);
    const segment = { ...textSegment(doc.source, doc.hosts), touched: [0] };
    const found: ICapture = {
      adapter: doc.adapter,
      segments: [segment],
      text: '',
      failure: null
    };
    expect(touchedMark(found, doc.hosts)).toBe(doc.marks()[0]);
  });

  it('is null when nothing is touched or rendered', () => {
    const source = fakeSource(NOTED);
    const segment = textSegment(source, hosts);
    const found: ICapture = {
      adapter: fakeAdapter([source]),
      segments: [segment],
      text: '',
      failure: null
    };
    expect(touchedMark(found, hosts)).toBeNull();
  });
});
