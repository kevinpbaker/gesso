import { focusRing, percent, type UiChild, type UiSemanticState } from 'gesso-core';
import { Button, keymap } from 'gesso-components';
import { computed, Each, internalState, Show } from 'gesso-framework';

import { findTeamMember, juniper } from './sample';

/** The class the form asks about, and the person who taught it. */
const LESSON = juniper.classes.find(lesson => lesson.kind === 'Glazing')!;
const TEACHER = findTeamMember(LESSON.teacherId)!;

const STARS = [1, 2, 3, 4, 5];
const RING = focusRing();

// #region feedback
/**
 * Feedback on a glazing class: a star rating and a button.
 *
 * `Button` is the library's, and Enter or Space on a focused button is
 * a press, so it needs no keys of its own. The rating is built here
 * from elements, so it binds its own: one tab stop for all five
 * stars, the arrows to move the rating, Home and End for the ends.
 */
export function ClassFeedback(): UiChild {
  const rating = internalState(3);
  const sent = internalState(false);
  const rate = (stars: number) => {
    rating.value = Math.min(5, Math.max(1, stars));
    sent.value = false;
  };

  return (
    <column gap={14} padding={20} width={percent(100)} height={percent(100)} y="center">
      <text text={`How was ${LESSON.title} with ${TEACHER.name}?`} textStyle="title" />
      <row
        role="radiogroup"
        label="Rating"
        focusable
        gap={4}
        padding={4}
        borderRadius={6}
        modifiers={[RING]}
        onKeyDown={keymap({
          ArrowRight: () => rate(rating.value + 1),
          ArrowUp: () => rate(rating.value + 1),
          ArrowLeft: () => rate(rating.value - 1),
          ArrowDown: () => rate(rating.value - 1),
          Home: () => rate(1),
          End: () => rate(5)
        })}>
        <Each of={STARS} by={stars => stars}>
          {stars => (
            <text
              role="radio"
              label={stars === 1 ? '1 star' : `${stars} stars`}
              states={computed((): UiSemanticState[] => (rating.value === stars ? ['checked'] : []))}
              text={computed(() => (stars <= rating.value ? '★' : '☆'))}
              textStyle="headline"
              color={computed(() => (stars <= rating.value ? 'primary' : 'textMuted'))}
              cursor="pointer"
              onClick={() => rate(stars)}
            />
          )}
        </Each>
      </row>
      <row gap={12} y="center">
        <Button label="Send feedback" variant="filled" tone="accent" onClick={() => (sent.value = true)} />
        <Show when={sent}>
          {() => <text text={`Sent to ${TEACHER.name}`} textStyle="bodySmall" color="textMuted" />}
        </Show>
      </row>
    </column>
  );
}
// #endregion feedback
