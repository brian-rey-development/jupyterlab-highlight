import { afterEach, describe, expect, it, vi } from 'vitest';
import { focusQuietly } from '../ui';
import { WidgetInteractions } from '../widget-interactions';
import { NOTED, NOTED_HTML, press, renderedDoc } from './ui-fixtures';

const LINKED = '==[link](#) text==';
const LINKED_HTML =
  '<p><mark class="jp-hl jp-hl-default jp-hl-has-note" tabindex="0"><a href="#">link</a> text</mark></p>';
const instances: WidgetInteractions[] = [];

function setup(text = NOTED, html = NOTED_HTML) {
  const doc = renderedDoc(text, html);
  const handlers = {
    contextMenu: vi.fn(),
    openMark: vi.fn(),
    hoverMark: vi.fn()
  };
  const interactions = new WidgetInteractions(doc.adapter, doc.hosts, handlers);
  instances.push(interactions);
  return { ...doc, handlers, interactions };
}

function fire(target: Element, type: string, init: MouseEventInit = {}): void {
  target.dispatchEvent(new MouseEvent(type, { bubbles: true, ...init }));
}

afterEach(() => {
  instances.splice(0).forEach(i => i.dispose());
  window.getSelection()?.removeAllRanges();
  document.body.innerHTML = '';
});

describe('WidgetInteractions clicks and keys', () => {
  it('opens the editor when a mark is clicked', () => {
    const { marks, handlers, adapter } = setup();
    fire(marks()[0], 'click');
    expect(handlers.openMark).toHaveBeenCalledWith(adapter, marks()[0]);
  });

  it('leaves a click on a link inside a mark to the link', () => {
    const { marks, handlers } = setup(LINKED, LINKED_HTML);
    const link = marks()[0].querySelector('a');
    if (!link) {
      throw new Error('expected a link');
    }
    fire(link, 'click');
    expect(handlers.openMark).not.toHaveBeenCalled();
  });

  it('opens the editor from the keyboard on the mark itself', () => {
    const { marks, handlers } = setup();
    const event = press(marks()[0], { key: 'Enter' });
    expect(event.defaultPrevented).toBe(true);
    press(marks()[0], { key: ' ' });
    expect(handlers.openMark).toHaveBeenCalledTimes(2);
  });

  it('does not steal Enter from a link inside a mark', () => {
    const { marks, handlers } = setup(LINKED, LINKED_HTML);
    const link = marks()[0].querySelector('a');
    if (!link) {
      throw new Error('expected a link');
    }
    const event = press(link, { key: 'Enter' });
    expect(event.defaultPrevented).toBe(false);
    expect(handlers.openMark).not.toHaveBeenCalled();
    press(marks()[0], { key: 'Enter' });
    expect(handlers.openMark).toHaveBeenCalledTimes(1);
  });
});

describe('WidgetInteractions hover and menu', () => {
  it('reports hovering a noted mark and leaving it', () => {
    const { marks, handlers, adapter } = setup();
    fire(marks()[0], 'mouseover');
    expect(handlers.hoverMark).toHaveBeenCalledWith(adapter, marks()[0]);
    fire(marks()[0], 'mouseout', { relatedTarget: document.body });
    expect(handlers.hoverMark).toHaveBeenLastCalledWith(adapter, null);
  });

  it('keeps the preview while the pointer stays inside the mark', () => {
    const { marks, handlers } = setup(LINKED, LINKED_HTML);
    const link = marks()[0].querySelector('a');
    fire(marks()[0], 'mouseout', { relatedTarget: link });
    expect(handlers.hoverMark).not.toHaveBeenCalled();
  });

  it('follows keyboard focus the same way', () => {
    const { marks, handlers, adapter } = setup();
    marks()[0].dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(handlers.hoverMark).toHaveBeenCalledWith(adapter, marks()[0]);
    marks()[0].dispatchEvent(
      new FocusEvent('focusout', {
        bubbles: true,
        relatedTarget: document.body
      })
    );
    expect(handlers.hoverMark).toHaveBeenLastCalledWith(adapter, null);
  });

  it('hands the capture under the pointer to the context menu', () => {
    const { marks, handlers } = setup();
    fire(marks()[0], 'contextmenu');
    const [found] = handlers.contextMenu.mock.calls[0];
    expect(found.segments).toHaveLength(1);
    expect(found.segments[0].touched).toEqual([0]);
  });

  it('lets Shift open the browser menu instead', () => {
    const { marks, handlers } = setup();
    fire(marks()[0], 'contextmenu', { shiftKey: true });
    expect(handlers.contextMenu).toHaveBeenCalledWith(null);
  });

  it('stops reacting once disposed', () => {
    const { marks, handlers, interactions } = setup();
    interactions.dispose();
    expect(interactions.isDisposed).toBe(true);
    fire(marks()[0], 'click');
    expect(handlers.openMark).not.toHaveBeenCalled();
  });
});

describe('WidgetInteractions programmatic focus', () => {
  it('does not start a preview when the extension moves focus itself', () => {
    const { marks, handlers } = setup();
    focusQuietly(marks()[0]);
    expect(handlers.hoverMark).not.toHaveBeenCalled();
  });

  it('still starts a preview when the user focuses the mark', () => {
    const { marks, handlers, adapter } = setup();
    marks()[0].focus();
    expect(handlers.hoverMark).toHaveBeenCalledWith(adapter, marks()[0]);
  });
});
