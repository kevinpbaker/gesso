import { elementIsland, island, provideIsland } from 'gesso-framework';

/** What the tracking widget shows: one order and where its parcel is. */
export interface TrackingProps {
  readonly order: string;
  readonly status: string;
}

/**
 * A carrier's tracking widget, the kind of element that comes from
 * another vendor as DOM. The island motion example puts two of them in
 * a scrolling list, one with a stand-in and one without.
 */
export const TrackingWidget = island<TrackingProps>('docs-tracking-widget');

function show(element: HTMLElement, props: TrackingProps): void {
  element.textContent = `${props.order}, ${props.status}`;
}

/**
 * The shell's side: a plain element in the page's own text colour, with
 * the padding of the canvas text that stands in for it, so the two line
 * up when the element comes back.
 */
export const trackingWidgetIsland = provideIsland(
  TrackingWidget,
  elementIsland<TrackingProps, never>(({ document }, props) => {
    const element = document.createElement('div');
    element.style.cssText =
      'box-sizing:border-box;display:flex;align-items:center;padding:0 13px;' +
      'font-family:inherit;font-size:14px;color:inherit;white-space:nowrap;overflow:hidden';
    show(element, props);
    return element;
  }, show)
);
