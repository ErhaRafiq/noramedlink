import { act, renderHook } from "@testing-library/react-native";

import { useShowMore } from "./use-show-more";

describe("useShowMore", () => {
  it("shows 20, then 20 more each time, and says when there is no more", async () => {
    const { result } = await renderHook(() => useShowMore(45, "a"));
    expect(result.current).toMatchObject({ count: 20, hasMore: true, remaining: 25 });
    await act(async () => result.current.showMore());
    expect(result.current).toMatchObject({ count: 40, remaining: 5 });
    await act(async () => result.current.showMore());
    expect(result.current).toMatchObject({ count: 45, hasMore: false, remaining: 0 });
  });

  it("shows everything of a short list, with no button", async () => {
    const { result } = await renderHook(() => useShowMore(7, "a"));
    expect(result.current).toMatchObject({ count: 7, hasMore: false });
  });

  it("starts again at 20 when the search or filter changes", async () => {
    const { result, rerender } = await renderHook(({ key }: { key: string }) => useShowMore(100, key), {
      initialProps: { key: "a" },
    });
    await act(async () => result.current.showMore());
    expect(result.current.count).toBe(40);
    await rerender({ key: "b" });
    expect(result.current.count).toBe(20);
  });
});
