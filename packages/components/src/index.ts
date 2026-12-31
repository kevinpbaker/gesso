/**
 * `gesso-components` — the component library.
 *
 * Every control here follows one contract:
 * controlled by default with an optional `defaultX` that makes it
 * self-managing, themed through `UiTheme`'s control tokens with no
 * colour props of its own, keyboard operable from a keymap that is
 * data, and emitting `role`, `label`, `value` and `states` from the day
 * it was written.
 *
 * It may import `gesso-core` and `gesso-framework`, never the
 * playground.
 */
export { Button, type ButtonProps, type ButtonSize, type ButtonTone, type ButtonVariant } from './Button';
export {
  controlTokens,
  type ButtonPaint,
  type ButtonSizeTokens,
  type ButtonTokens,
  type ControlRadiusTokens,
  type ControlTokens,
  type MenuRowTokens,
  type MenuTokens,
  chartTokens,
  type ChartTokens
} from './tokens';
export { Checkbox, type CheckboxProps } from './Checkbox';
export { Link, type LinkProps, type LinkUnderline } from './Link';
export { Alert, type AlertProps, type AlertTone } from './Alert';
export { Meter, type MeterProps, type MeterOptimum } from './Meter';
export { SegmentedControl, type SegmentedControlProps, type SegmentedOption } from './SegmentedControl';
export { Breadcrumb, type BreadcrumbProps, type BreadcrumbItem } from './Breadcrumb';
export { Pagination, type PaginationProps } from './Pagination';
export { Chip, type ChipProps, type ChipSize, type ChipVariant } from './Chip';
export { Switch, type SwitchProps } from './Switch';
export { RadioGroup, type RadioGroupProps, type RadioOption } from './Radio';
export { TextInput, TextArea, type TextInputProps, type TextAreaProps } from './TextInput';
export { NativeInput, type NativeInputProps } from './NativeInput';
export { Slider, type SliderProps } from './Slider';
export { RangeSlider, type RangeSliderLook, type RangeSliderProps } from './RangeSlider';
export { NumberInput, type NumberInputProps } from './NumberInput';
export { RichTextEditor, richTextShortcuts, type RichTextEditorProps } from './richText/RichTextEditor';
export { RichTextView, type RichTextViewProps } from './richText/RichTextView';
export {
  mentionCompletions,
  referenceCompletions,
  type RichTextCompletionSource,
  type RichTextMentionable,
  type RichTextOption,
  type RichTextReferenceOptions,
  type RichTextSearch,
  type RichTextShortcut,
  type RichTextSuggestion,
  type RichTextTrigger
} from './richText/completion';
export { type RichTextToken } from './richText/inline';
export { RICH_TEXT_SLASH_COMMANDS, type RichTextBlockKind, type RichTextSlashCommand } from './richText/slash';
export { Card, Divider, Toolbar, Tabs, Accordion } from './Structure';
export { TabBar, type TabBarProps, type TabBarTab } from './TabBar';
export type { ToolbarItem } from './ToolbarItems';
export {
  InspectorSection,
  InspectorRow,
  UnitField,
  sharedValue,
  parseQuantity,
  type InspectorSectionProps,
  type InspectorRowProps,
  type UnitFieldProps,
  type NudgePhase,
  type SharedValue
} from './Inspector';
export * from './canvas';
export {
  Viewport,
  clampCamera,
  fitCamera,
  zoomCameraAt,
  type ViewportCamera,
  type ViewportFrame,
  type ViewportProps
} from './Viewport';
export type {
  CardProps,
  DividerProps,
  ToolbarProps,
  TabsProps,
  TabDefinition,
  AccordionProps,
  AccordionSection
} from './Structure';
export { SplitPane, type SplitPaneProps } from './SplitPane';
export { DockLayout, type DockLayoutProps, type DockPanel } from './dock/DockLayout';
export {
  closeDockPanel,
  dockColumn,
  dockRow,
  dockTabs,
  moveDockPanel,
  openDockPanels,
  reviveDock,
  showDockPanel,
  type DockNode,
  type DockPlace,
  type DockSide,
  type DockSplit,
  type DockTabs
} from './dock/dockTree';
export { PanelGroup, type PanelGroupPanel, type PanelGroupProps } from './PanelGroup';
export { StatusBar, zoomStep, type StatusBarItem, type StatusBarProps, type StatusBarTone } from './StatusBar';
export { FindBar, type FindBarProps } from './FindBar';
export { Dialog, type DialogProps } from './Dialog';
export { agentConfirmDialog, type AgentConfirmDialogOptions } from './AgentConfirmDialog';
export { AgentActivityToast, type AgentActivityToastProps } from './AgentActivityToast';
export { Drawer, type DrawerProps, type DrawerSide } from './Drawer';
export { ColorPalette, normalizeHex, PALETTE, type ColorPaletteProps, type PaletteColor } from './ColorPalette';
export { ColorPicker, hexOfHsv, hsvOfHex, type ColorPickerProps, type Hsv } from './ColorPicker';
export { Menu, type MenuProps, type MenuItem } from './Menu';
export { ContextMenus, type ContextMenusProps } from './ContextMenus';
export { MenuBar, type MenuBarProps } from './MenuBar';
export { isMenuBarSubmenu, MENU_BAR_CLOSED, MENU_SEPARATOR, menuBarLevels, menuBarStep } from './menuBarModel';
export type {
  MenuBarContext,
  MenuBarEntry,
  MenuBarMenu,
  MenuBarState,
  MenuBarStep,
  MenuBarSubmenu
} from './menuBarModel';
export { Select, type SelectProps, type SelectOption } from './Select';
export { DatePicker, type DatePickerProps } from './DatePicker';
export { addDays, addMonths, formatDate, isoDate, monthGrid, parseIsoDate, todayIso } from './calendar';
export { Combobox, comboboxRank, filterCombobox, type ComboboxProps, type ComboboxOption } from './Combobox';
export { KeyCap, type KeyCapProps } from './KeyCap';
export {
  ShortcutSheet,
  shortcutSections,
  filterShortcutSections,
  type ShortcutSheetEntry,
  type ShortcutSheetProps,
  type ShortcutSheetRow,
  type ShortcutSheetSection
} from './ShortcutSheet';
export {
  CommandPalette,
  commandPaletteMatch,
  filterCommands,
  shortcutCommands,
  type CommandMatch,
  type CommandPaletteItem,
  type CommandPaletteProps
} from './CommandPalette';
export {
  Tooltip,
  tooltip,
  tooltipContent,
  type TooltipArgs,
  type TooltipModifierOptions,
  type TooltipProps
} from './Tooltip';
export { Toast, type ToastProps, type ToastPlacement } from './Toast';
export { LazyList, type LazyListProps } from './LazyList';
export {
  PlainView,
  plainNodeOf,
  type PlainAction,
  type PlainLimits,
  type PlainNode,
  type PlainNodeType,
  type PlainViewProps
} from './PlainView';
export { DataTable, type DataColumn, type DataTableProps, type DataTableSort } from './DataTable';
export { DataGrid, type DataGridCell, type DataGridColumn, type DataGridProps, type DataGridRange } from './DataGrid';
export {
  cellName,
  columnIndex,
  columnLetters,
  createFormulaEvaluator,
  formatFormulaNumber,
  formatFormulaValue,
  formulaError,
  isFormulaError,
  parseCellName,
  type FormulaError,
  type FormulaErrorCode,
  type FormulaEvaluator,
  type FormulaResolver,
  type FormulaValue
} from './formula';
export {
  NavigationRail,
  type NavigationRailProps,
  type NavigationItem,
  type NavigationDestination,
  type NavigationGroup,
  type NavigationIcon
} from './NavigationRail';
export { Popover, type PopoverProps, type PopoverSide, type PopoverAlign } from './Popover';
export { Tree, type TreeDecoration, type TreeNode, type TreeProps } from './Tree';
export {
  Image,
  Video,
  Icon,
  Spinner,
  ProgressBar,
  type ImageProps,
  type VideoProps,
  type IconProps,
  type SpinnerProps,
  type ProgressBarProps
} from './Media';
export { Picture, type PictureProps } from './Picture';
export { Badge, type BadgeProps, type BadgeTone } from './Badge';
export { Avatar, type AvatarProps, type AvatarShape, type AvatarSize } from './Avatar';
export {
  Tour,
  tourAnchor,
  tourTarget,
  toursChanged,
  toursUnder,
  type TourAdvance,
  type TourBlocks,
  type TourCard,
  type TourCardWidth,
  type TourMotion,
  type TourMotionReport,
  type TourProps,
  type TourReport,
  type TourSide,
  type TourStep,
  type TourStepControls,
  type TourStepReport,
  type TourTarget
} from './Tour';
export { ScrollArea, type ScrollAreaProps } from './ScrollArea';
export { Skeleton, SkeletonText, type SkeletonProps, type SkeletonTextProps } from './Skeleton';
export { useOverlay, type OverlayHandle, type OverlayOptions } from './overlay';
export { virtualList, stepIndex, type VirtualList } from './virtual';
export { controlled, type ControlledValue } from './controlled';
export {
  field,
  fieldArray,
  form,
  type Field,
  type FieldArray,
  type FieldArrayOptions,
  type FieldBinding,
  type FieldChecks,
  type FieldOptions,
  type FieldRow,
  type FormGroup,
  type FormMember,
  type FormMembers,
  type FormOptions,
  type FormValues,
  type ValueOf
} from './form';
export {
  allOf,
  email,
  matches,
  maxLength,
  minLength,
  pattern,
  range,
  required,
  type AsyncValidator,
  type FormValidator,
  type Problems,
  type Schema,
  type Validator
} from './validate';
export { controlDescription, controlMessage } from './message';
export { trackFocus, type ControlFocus } from './focus';
export { keymap, quantize, type ControlLayoutProps, type Keymap } from './internals';
export { VideoPlayer, Captions, clockTime, type VideoPlayerProps, type CaptionsProps } from './VideoPlayer';
export {
  VideoControls,
  followTransport,
  type VideoControlsOptions,
  type VideoControlsProps,
  type VideoReadout
} from './VideoControls';
export { componentMessages, type ComponentMessageId, type ComponentMessages } from './messages';
export {
  Chart,
  type ChartProps,
  type ChartKind,
  type ChartPoint,
  type ChartRow,
  type ChartScale,
  type ChartSeries,
  type ChartSpec,
  type ChartXAxis,
  type ChartYAxis
} from './Chart';
export { describeChart, type ChartSay } from './chart/describe';
export {
  CodeEditor,
  type CodeCommand,
  type CodeEditorHandle,
  type CodeEditorProps,
  type CodePosition,
  type CodeSelectionChange
} from './code/CodeEditor';
export {
  wordCompletions,
  type CodeCompletion,
  type CodeCompletionRequest,
  type CodeCompletionSource
} from './code/completion';
export type { CodeChange } from './code/document';
export type { CodeSelection } from './code/selection';
export {
  CODE_TOKEN_KINDS,
  jsonLanguage,
  typescriptLanguage,
  type CodeLanguage,
  type CodeTokenKind
} from './code/language';
export { codeTokens, type CodeTokens } from './code/theme';
