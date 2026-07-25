import { Progress as ProgressPrimitive } from "@base-ui/react/progress"

import { cn } from "@/lib/utils"

/**
 * Added by `npx shadcn add progress` (official registry, `style: base-nova`) and then
 * re-geometried to the Phase 2 UI-SPEC contract. No npm dependency was installed —
 * `@base-ui/react/progress` already shipped in the tree.
 *
 * Accessibility contract (UI-SPEC §Accessibility). `ProgressPrimitive.Root` renders the
 * container with `role="progressbar"`, `aria-valuemin={min}` (0) and `aria-valuemax={max}`
 * (100), and sets `aria-valuenow` to `value ?? undefined` — so passing `value={null}`
 * OMITS `aria-valuenow`, which is exactly what an indeterminate bar must do. See
 * `@base-ui/react/progress/root/ProgressRoot.js`. Pass `aria-label` through; it is
 * forwarded onto the same element.
 *
 * Geometry (binding, UI-SPEC §2): 8px tall (`h-2`), full width, `rounded-full`, track
 * `bg-muted`, fill `bg-primary`, width transitioning 200ms linear. The bar is deliberately
 * NOT blue — this phase adds zero new uses of blue or indigo.
 *
 * Indeterminate (`value={null}`): base-ui marks the indicator `data-indeterminate`, and
 * the fill becomes a 30%-wide band translating across the track. `prefers-reduced-motion`
 * (see `src/index.css`) disables both the width transition and the translation, leaving a
 * static full-width `bg-muted-foreground/20` fill.
 */
function Progress({
  className,
  children,
  value,
  ...props
}: ProgressPrimitive.Root.Props) {
  return (
    <ProgressPrimitive.Root
      value={value}
      data-slot="progress"
      className={cn("w-full", className)}
      {...props}
    >
      {children}
      <ProgressTrack>
        <ProgressIndicator />
      </ProgressTrack>
    </ProgressPrimitive.Root>
  )
}

function ProgressTrack({ className, ...props }: ProgressPrimitive.Track.Props) {
  return (
    <ProgressPrimitive.Track
      className={cn(
        "relative flex h-2 w-full items-center overflow-x-hidden rounded-full bg-muted",
        className
      )}
      data-slot="progress-track"
      {...props}
    />
  )
}

function ProgressIndicator({
  className,
  ...props
}: ProgressPrimitive.Indicator.Props) {
  return (
    <ProgressPrimitive.Indicator
      data-slot="progress-indicator"
      className={cn(
        "h-full rounded-full bg-primary transition-[width] duration-200 ease-linear",
        "data-[indeterminate]:w-[30%] data-[indeterminate]:animate-progress-indeterminate",
        className
      )}
      {...props}
    />
  )
}

function ProgressLabel({ className, ...props }: ProgressPrimitive.Label.Props) {
  return (
    <ProgressPrimitive.Label
      className={cn("text-sm font-medium", className)}
      data-slot="progress-label"
      {...props}
    />
  )
}

function ProgressValue({ className, ...props }: ProgressPrimitive.Value.Props) {
  return (
    <ProgressPrimitive.Value
      className={cn(
        "ml-auto text-sm text-muted-foreground tabular-nums",
        className
      )}
      data-slot="progress-value"
      {...props}
    />
  )
}

export {
  Progress,
  ProgressTrack,
  ProgressIndicator,
  ProgressLabel,
  ProgressValue,
}
