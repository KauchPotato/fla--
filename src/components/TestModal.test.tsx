import { describe, it, expect, vi } from "vitest";
import { createSignal, Show } from "solid-js";
import { render } from "solid-js/web";
import TestModal from "./TestModal";
import type { TestCase } from "./TestModal";

describe("TestModal Component", () => {
  it("confirms deletion of the last test case and closes", () => {
    const testCase: TestCase = {
      id: "case-1",
      name: "Test 1",
      input: "101",
      expectedOutput: "",
      expected: "acc",
      cutoff: 0,
    };
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    const [open, setOpen] = createSignal(true);
    const container = document.createElement("div");
    document.body.appendChild(container);

    const dispose = render(
      () => (
        <Show when={open()}>
          <TestModal
            open={open()}
            mode="edit"
            testCases={[testCase]}
            onConfirm={(cases) => {
              onConfirm(cases);
              setOpen(false);
            }}
            onClose={() => {
              onClose();
              setOpen(false);
            }}
            onRunIndividually={() => {}}
            runningIndividually={false}
            debugging={false}
            debuggingTestCaseId={undefined}
            onStartDebug={() => {}}
            onEndDebug={() => {}}
            onPlay={() => {}}
            onPause={() => {}}
            onStep={() => {}}
            onReset={() => {}}
            playing={false}
            paused={false}
            speed={1}
            onSpeedChange={() => {}}
            dynamicMode={false}
            onDynamicToggle={() => {}}
          />
        </Show>
      ),
      container,
    );

    container.querySelector<HTMLButtonElement>('[title="Remove"]')!.click();
    const confirmButton = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent?.includes("CONFIRM"),
    )!;

    expect(confirmButton.disabled).toBe(false);
    confirmButton.click();

    expect(onConfirm).toHaveBeenCalledWith([]);
    expect(onClose).not.toHaveBeenCalled();
    expect(container.querySelector('[data-close-btn]')).toBeNull();

    dispose();
    container.remove();
  });
});