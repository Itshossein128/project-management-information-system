import { useCallback, useEffect, useRef } from "react";
import { driver, type Driver, type DriveStep, type PopoverDOM } from "driver.js";
import { useTranslation } from "react-i18next";
import { isRTL } from "@/app/lib/i18n";

export interface TourStepConfig {
  element: string;
  popover: {
    title: string;
    description: string;
    side?: "top" | "right" | "bottom" | "left";
    align?: "start" | "center" | "end";
  };
  onHighlight?: () => void;
}

interface UseProductTourOptions {
  tourId: string;
  steps: TourStepConfig[];
  autoStart?: boolean;
}

const SVG_NS = "http://www.w3.org/2000/svg";

function createSvgIcon(paths: string[], className?: string): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  if (className) svg.setAttribute("class", className);
  for (const d of paths) {
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    svg.appendChild(path);
  }
  return svg;
}

function createCompassIcon(): SVGSVGElement {
  const svg = createSvgIcon(["m16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z"]);
  const circle = document.createElementNS(SVG_NS, "circle");
  circle.setAttribute("cx", "12");
  circle.setAttribute("cy", "12");
  circle.setAttribute("r", "10");
  svg.prepend(circle);
  return svg;
}

function createCheckCircleIcon(): SVGSVGElement {
  const svg = createSvgIcon(["M21.801 10A10 10 0 1 1 17 3.335", "m9 11 3 3L22 4"]);
  return svg;
}

function createCloseIcon(): SVGSVGElement {
  return createSvgIcon(["M18 6 6 18", "m6 6 12 12"]);
}

function createCheckIcon(): SVGSVGElement {
  return createSvgIcon(["M20 6 9 17l-5-5"], "velora-tour-done-check");
}

interface TourRenderLabels {
  badgeLabel: string;
  finalStepBadge: string;
  closeLabel: string;
  kbdNavigate: string;
  kbdClose: string;
}

function decorateTourPopover(
  popover: PopoverDOM,
  activeIndex: number,
  totalSteps: number,
  driverInstance: Driver,
  rtl: boolean,
  labels: TourRenderLabels,
) {
  const currentStep = activeIndex + 1;
  const isFirst = activeIndex === 0;
  const isFinal = currentStep >= totalSteps;
  const progressPercent = totalSteps > 0 ? Math.round((currentStep / totalSteps) * 100) : 100;

  popover.wrapper.setAttribute("dir", rtl ? "rtl" : "ltr");
  popover.wrapper.dataset.stepPosition = isFinal ? "final" : isFirst ? "first" : "middle";

  // 1. Flush top progress rail
  const progressTrack = document.createElement("div");
  progressTrack.className = "velora-tour-progress-track";
  progressTrack.setAttribute("aria-hidden", "true");
  const progressFill = document.createElement("div");
  progressFill.className = "velora-tour-progress-fill";
  progressFill.style.setProperty("--tour-progress", `${progressPercent}%`);
  progressTrack.appendChild(progressFill);
  popover.wrapper.prepend(progressTrack);

  // 2. Eyebrow header with compass / completion icon & localized step label
  const eyebrow = document.createElement("div");
  eyebrow.className = "velora-tour-eyebrow";
  eyebrow.setAttribute("aria-hidden", "true");

  const iconBadge = document.createElement("span");
  iconBadge.className = "velora-tour-icon-badge";
  iconBadge.appendChild(isFinal ? createCheckCircleIcon() : createCompassIcon());

  const meta = document.createElement("div");
  meta.className = "velora-tour-eyebrow-meta";

  const pill = document.createElement("span");
  pill.className = "velora-tour-badge-pill";
  pill.textContent = isFinal && totalSteps > 1 ? labels.finalStepBadge : labels.badgeLabel;
  meta.appendChild(pill);

  if (totalSteps > 1) {
    const stepChip = document.createElement("span");
    stepChip.className = "velora-tour-step-chip";
    stepChip.textContent = rtl
      ? `گام ${currentStep.toLocaleString("fa-IR")} از ${totalSteps.toLocaleString("fa-IR")}`
      : `Step ${currentStep} of ${totalSteps}`;
    meta.appendChild(stepChip);
  }

  eyebrow.appendChild(iconBadge);
  eyebrow.appendChild(meta);
  popover.wrapper.insertBefore(eyebrow, popover.title);

  // 3. Crisp SVG close button with localized accessible label
  popover.closeButton.replaceChildren(createCloseIcon());
  popover.closeButton.setAttribute("aria-label", labels.closeLabel);
  popover.closeButton.setAttribute("title", labels.closeLabel);

  // 4. Interactive step dots beside the preserved `.driver-popover-progress-text`
  const progressGroup = document.createElement("div");
  progressGroup.className = "velora-tour-progress-group";

  if (totalSteps > 1 && totalSteps <= 12) {
    const dots = document.createElement("div");
    dots.className = "velora-tour-dots";
    dots.setAttribute("role", "tablist");
    dots.setAttribute("aria-label", labels.badgeLabel);

    for (let idx = 0; idx < totalSteps; idx += 1) {
      const dot = document.createElement("button");
      dot.type = "button";
      dot.className = "velora-tour-dot";
      dot.dataset.state = idx === activeIndex ? "active" : idx < activeIndex ? "done" : "upcoming";
      dot.setAttribute(
        "aria-label",
        rtl
          ? `رفتن به گام ${(idx + 1).toLocaleString("fa-IR")}`
          : `Go to step ${idx + 1}`,
      );
      dot.setAttribute("aria-current", idx === activeIndex ? "step" : "false");
      dot.addEventListener("click", (event) => {
        event.stopPropagation();
        if (idx !== activeIndex) {
          driverInstance.moveTo(idx);
        }
      });
      dots.appendChild(dot);
    }

    progressGroup.appendChild(dots);
  }

  popover.footer.insertBefore(progressGroup, popover.footerButtons);
  progressGroup.appendChild(popover.progress);

  // 5. Add a crisp checkmark icon inside the final Done button
  if (isFinal && popover.nextButton.classList.contains("driver-popover-done-btn")) {
    popover.nextButton.prepend(createCheckIcon());
  }

  // 6. Desktop keyboard shortcut micro-bar
  const kbdBar = document.createElement("div");
  kbdBar.className = "velora-tour-kbd-bar";
  kbdBar.setAttribute("aria-hidden", "true");

  const navHint = document.createElement("span");
  navHint.className = "velora-tour-kbd-item";
  const kbdKeys = document.createElement("span");
  kbdKeys.className = "velora-tour-kbd-keys";
  kbdKeys.setAttribute("dir", "ltr");
  const kbdLeft = document.createElement("kbd");
  kbdLeft.className = "velora-tour-kbd";
  kbdLeft.textContent = "←";
  const kbdRight = document.createElement("kbd");
  kbdRight.className = "velora-tour-kbd";
  kbdRight.textContent = "→";
  kbdKeys.append(kbdLeft, kbdRight);
  const navText = document.createElement("span");
  navText.textContent = labels.kbdNavigate;
  navHint.append(kbdKeys, navText);

  const escHint = document.createElement("span");
  escHint.className = "velora-tour-kbd-item";
  const kbdEsc = document.createElement("kbd");
  kbdEsc.className = "velora-tour-kbd";
  kbdEsc.textContent = "Esc";
  const escText = document.createElement("span");
  escText.textContent = labels.kbdClose;
  escHint.append(kbdEsc, escText);

  kbdBar.append(navHint, escHint);
  popover.wrapper.appendChild(kbdBar);
}

export function useProductTour({ tourId, steps, autoStart = true }: UseProductTourOptions) {
  const { t, i18n } = useTranslation();
  const driverObj = useRef<Driver | null>(null);
  const stepsRef = useRef(steps);
  stepsRef.current = steps;

  const markTourSeen = useCallback(() => {
    try {
      localStorage.setItem(`tour_seen_${tourId}`, "true");
    } catch (e) {
      console.error("Failed to save tour status to localStorage", e);
    }
  }, [tourId]);

  const startTour = useCallback(() => {
    const currentSteps = stepsRef.current;
    if (!currentSteps || currentSteps.length === 0) return;

    // Skip steps whose targets are not in the DOM yet (avoids empty popovers).
    const availableSteps = currentSteps.filter((step) => {
      try {
        return Boolean(document.querySelector(step.element));
      } catch {
        return false;
      }
    });
    if (availableSteps.length === 0) return;

    const rtl = isRTL(i18n.language);
    const isDark =
      typeof document !== "undefined" && document.documentElement.classList.contains("dark");

    const labels: TourRenderLabels = {
      badgeLabel: t("tour.badgeLabel", {
        defaultValue: rtl ? "راهنمای تعاملی" : "Interactive Guide",
      }),
      finalStepBadge: t("tour.finalStepBadge", {
        defaultValue: rtl ? "گام پایانی" : "Final Step",
      }),
      closeLabel: t("tour.closeLabel", {
        defaultValue: rtl ? "بستن راهنما" : "Close tour",
      }),
      kbdNavigate: t("tour.kbdNavigate", {
        defaultValue: rtl ? "جابجایی" : "Navigate",
      }),
      kbdClose: t("tour.kbdClose", {
        defaultValue: rtl ? "بستن" : "Close",
      }),
    };

    const formattedSteps: DriveStep[] = availableSteps.map((step) => ({
      element: step.element,
      popover: {
        title: step.popover.title,
        description: step.popover.description,
        side: step.popover.side || "bottom",
        align: step.popover.align || "start",
      },
    }));

    if (driverObj.current) {
      driverObj.current.destroy();
    }

    const driverInstance = driver({
      showProgress: true,
      animate: true,
      smoothScroll: true,
      stagePadding: 10,
      stageRadius: 14,
      popoverOffset: 16,
      popoverClass: "velora-tour-popover",
      overlayColor: "#0b1220",
      overlayOpacity: isDark ? 0.74 : 0.56,
      nextBtnText: t("tour.next", { defaultValue: rtl ? "بعدی ←" : "Next →" }),
      prevBtnText: t("tour.prev", { defaultValue: rtl ? "→ قبلی" : "← Prev" }),
      doneBtnText: t("tour.done", { defaultValue: rtl ? "متوجه شدم" : "Done" }),
      steps: formattedSteps,
      onPopoverRender: (popover, { state, driver: activeDriver }) => {
        const index = state.activeIndex ?? 0;
        decorateTourPopover(popover, index, availableSteps.length, activeDriver, rtl, labels);
      },
      onHighlightStarted: (_element, _step, { state }) => {
        const index = state.activeIndex ?? 0;
        availableSteps[index]?.onHighlight?.();
      },
    });

    driverObj.current = driverInstance;
    driverInstance.drive();
    // Record the tour as seen now rather than on driver's onDestroyed: driver
    // only fires that hook once its entry animation has committed the active
    // step, so dismissing the tour within that window would lose the flag and
    // auto-start the tour again on the next visit.
    markTourSeen();
  }, [i18n.language, t, markTourSeen]);

  useEffect(() => {
    if (!autoStart) return;
    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(max-width: 767px)").matches
    ) {
      return;
    }

    try {
      const hasSeen = localStorage.getItem(`tour_seen_${tourId}`);
      if (hasSeen) return;

      let attempts = 0;
      const maxAttempts = 20;
      const timer = window.setInterval(() => {
        attempts += 1;
        const hasAvailableTarget = stepsRef.current.some((step) => {
          try {
            return Boolean(document.querySelector(step.element));
          } catch {
            return false;
          }
        });

        if (hasAvailableTarget) {
          window.clearInterval(timer);
          startTour();
        } else if (attempts >= maxAttempts) {
          window.clearInterval(timer);
        }
      }, 300);

      return () => window.clearInterval(timer);
    } catch (e) {
      console.error("Failed to check tour status from localStorage", e);
    }
  }, [tourId, autoStart, startTour]);

  useEffect(() => {
    return () => {
      driverObj.current?.destroy();
    };
  }, []);

  return { startTour };
}
