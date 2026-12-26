---
description: Group fields with form, check them with validators that compose, refuse a bad submit, and tell a screen reader what went wrong.
---

# Forms

`form` from `gesso-components` holds a screen's fields and their rules.
It knows which fields are wrong, whether anyone has been in them yet,
where the caret goes when a submit fails, and it announces each message
so a person who cannot see the red border still hears it.

<LiveExample id="classbooking" height="460" />

<<< @/src/examples/ClassBookingExample.tsx#form

Press Book with the form empty. Nothing is booked, the caret lands in
Name, and each rule that failed says so under its control. Raise Seats
to 4 and press Book again: the first class has three seats left, so a
rule that reads two fields puts its message under Seats.

## When you need a form

A control given `value` and `onChange` is complete on its own
([Using components](/guide/using-components) shows it), and a screen with
two fields and no rules is better without a group:

```tsx
<TextInput label="Search products" value={query} onChange={next => (query.value = next)} />
```

Use `form` when there are rules, a submit, or a message to place.

## The group

`form(ctx, fields, options)` takes the component's context because it
moves the caret and follows every field for as long as the screen is up.
`booking.fields` is the object you passed, so `booking.fields.email` is a
`Field<string>` and the values that `onSubmit` receives are typed
`{ name: string; email: string; classId: string; seats: number }`.
Nothing is looked up by a string and nothing is typed twice.

### Binding a field to a control

`bind()` spreads everything a control needs: the value, the writer, the
message to show, whether the field is required, and the ref the form
focuses when that field is the first one wrong.

```tsx
<TextInput label="Email" {...booking.fields.email.bind()} />
<Checkbox label="Send me the class newsletter" {...signUp.fields.newsletter.bindAs('checked')} />
```

`bindAs` is for a control that calls its value something else. A
`Checkbox` takes `checked`, so `bindAs('checked')` hands it `checked`
and no `value` it would reject.

### The four cells

| Cell        | True when                                               |
| ----------- | ------------------------------------------------------- |
| `valid`     | every field passes and no form-wide rule found anything |
| `dirty`     | some field differs from the value it started with       |
| `touched`   | somebody has been in a field and left it again          |
| `submitted` | the form has been submitted at least once, valid or not |

They are cells, so bind them:

```tsx
<Button label="Save" disabled={computed(() => !booking.valid.value)} onClick={() => void booking.submit()} />
```

A field shows its message once it is `touched` or the form is
`submitted`, and not before. Nobody is told they got it wrong while
they are still typing it for the first time.

### Submit

`submit()` marks every field touched, blocks if anything is wrong,
focuses the first field that failed in declaration order, and otherwise
runs `onSubmit`.

It returns a promise, and **it runs the handler in the same task when
no check is pending.** A browser grants a popup, a clipboard write or a
file picker only while the gesture that asked for it is fresh, so a
submit that always awaited would break every handler that opens one.
Await the promise when a field has an asynchronous check in flight.

A handler that saves returns the save's promise, and `submit()` settles
when it does:
`onSubmit: values => shop.request.book(values)` asks a channel, as in
[asking how a command ended](/structure/channels-and-the-barrier#request).

## Validators

A validator is a function from a value to a message or `null`, so
writing one is a line:

```ts
const noSpaces: Validator<string> = value => (value.includes(' ') ? 'Spaces are not allowed' : null);
```

The library ships the ones every form needs. Each takes the message to
show, so the words on the screen are yours:

| Validator                | Fails when                                                  |
| ------------------------ | ----------------------------------------------------------- |
| `required(message?)`     | the value is blank, empty, `NaN`, an empty list, or `false` |
| `minLength(n, message?)` | a string or list is shorter than `n`                        |
| `maxLength(n, message?)` | a string or list is longer than `n`                         |
| `pattern(re, message?)`  | a non-empty value does not match                            |
| `email(message?)`        | a non-empty value does not look like an address             |
| `range(min, max, m?)`    | a number is outside the range                               |
| `allOf(...checks)`       | any of them does; the first message wins                    |

A field runs its checks in order and shows the first message, so put
the cheap ones first. A field whose checks include `required` also
reports itself required to an assistive technology, so the rule is
written once. `pattern` and `email` pass an empty value on purpose:
`required` decides whether there must be a value, and the others decide
what it must look like.

## Checks across the whole form

A rule that reads two fields belongs to the form. A form validator
answers `Problems`: a message per field name, and one for the form
itself when the problem belongs to no single field. The seats rule in
the example is one. `matches` is the common case, ready made:

```ts
const signUp = form(ctx, fields, {
  validate: matches('password', 'again', 'The two passwords do not match')
});
```

A message addressed to a field appears under that field. `{ form: '...' }`
lands on the group's `error` cell, which shows once the form has been
submitted, and you place it.

## A validation library

Gesso depends on no schema library. It fixes the shape an adapter fills
in, which is one method:

```ts
const schema: Schema<Values> = {
  check(values) {
    const answer = Booking.safeParse(values);
    if (answer.success) {
      return null;
    }
    const fields: Record<string, string> = {};
    for (const issue of answer.error.issues) {
      fields[String(issue.path[0])] ??= issue.message;
    }
    return { fields } as Problems<Values>;
  }
};

const booking = form(ctx, fields, { schema });
```

A schema runs before the form's own validators and beside each field's
own, so adopting one keeps the `required()` a field already has.

## A check that has to ask a server

Whether a gift card code is live is not something a validator can
answer alone:

```ts
giftCard: field({
  initial: '',
  validate: [minLength(8, 'Codes are 8 characters')],
  validateAsync: code => api.giftCardLive(code).then(live => (live ? null : 'That code has been used'))
});
```

The check is a `resource` keyed on the field's value, so the field's
`status` uses the statuses that
[Loading and saving](/recipes/loading-and-saving) describes:

| Status    | What it means for the field                                                         |
| --------- | ----------------------------------------------------------------------------------- |
| `idle`    | there is no asynchronous check, or the field's own checks fail so nothing was asked |
| `loading` | a request is out. The field shows nothing, and the form is **not** valid            |
| `ready`   | the check answered, with or without a message                                       |
| `failed`  | the check could not be made. That counts as invalid, and the reason is shown        |

While it is loading the form will not go: `valid` is false, and a press
that gets through is awaited, not raced. A check that could not be made
blocks too, because a form must not pass a rule it never applied;
editing the field asks again. Nothing is asked while the field's own
checks fail, which is `idle`. `missing` never occurs.

## A field the application owns

A field is often the application's state, on a
[channel](/guide/state-and-services), where a view key is read-only and
a command writes it. How the person changes it decides which options to
give:

```tsx
const filters = form(ctx, {
  query: field({ initial: '', onChange: shop.send.setQuery }),
  inStock: field({ value: shop.view.inStock, onChange: shop.send.setInStock })
});
```

- **Text that someone types** takes `initial` and `onChange`. The form
  keeps the letters and sends each change. Do not give it the view key
  as its `value`: each letter goes to another thread and comes back, and
  one that comes back late replaces what was typed since.
- **A value set in one press**, such as a checkbox or a select, takes
  `value` and `onChange`. The form owns nothing here. It reads the key,
  writes through the command, and validates the value as it validates
  one of its own.

The form reads `initial` once, so a later change on the channel does not
reach the field. A field that starts from saved text has to be made after
the text has arrived, as [the tutorial](/guide/tutorial#_4-open-one-glaze)
makes its note.

A cell on the same thread answers before the next letter, so there
`value` is right for text too. Passing both `value` and `initial` throws
and names the field, because two owners is a bug.

## Lists of fields

`fieldArray` is for guests, tags or the lines of an order: a list that
grows and shrinks, where each row is an ordinary field.

```tsx
const party = form(ctx, {
  guests: fieldArray<string>({ initial: [''], each: { validate: [required('Every guest needs a name')] } })
});

<Each of={party.fields.guests.rows} by="key">
  {row => <TextInput label="Guest" {...row.field.bind()} />}
</Each>;
```

Each row has a `key` made when it was added and never reused, so the
right editor stays over the right row when one in the middle is removed.
`add`, `remove` and `move` change the list, and a row that fails takes
the caret like any other field. A list that lives on a channel is
changed by commands instead, because a field array that copied it would
be a second copy of the application's state.

## What a message does

A field's message is drawn under the control, set as the control's
description so it is read after the name when focus lands on the field,
and placed in a polite live region so it is announced when it appears.
The drawing is easy. The announcing is the part that applications skip,
which is why the form is in the component library.

## Next

[State and services](/guide/state-and-services) is where a value that
outlives one screen lives, including the channel a field can bind to.
