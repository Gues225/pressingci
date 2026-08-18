import { describe, it, expect } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useSortableData } from "../src/useSortableData";

interface Row {
  name: string;
  price: number;
}

const rows: Row[] = [
  { name: "Chemise", price: 500 },
  { name: "Costume", price: 3500 },
  { name: "Robe", price: 2000 },
];

describe("useSortableData", () => {
  it("returns items unsorted when no key is active", () => {
    const { result } = renderHook(() => useSortableData(rows));
    expect(result.current.sorted).toEqual(rows);
  });

  it("sorts ascending by a string field on first click", () => {
    const { result } = renderHook(() => useSortableData(rows));
    act(() => result.current.toggleSort("name"));
    expect(result.current.sorted.map((r) => r.name)).toEqual(["Chemise", "Costume", "Robe"]);
  });

  it("flips to descending on a second click of the same column", () => {
    const { result } = renderHook(() => useSortableData(rows));
    act(() => result.current.toggleSort("name"));
    act(() => result.current.toggleSort("name"));
    expect(result.current.sorted.map((r) => r.name)).toEqual(["Robe", "Costume", "Chemise"]);
  });

  it("sorts numeric fields numerically, not lexicographically", () => {
    const { result } = renderHook(() => useSortableData(rows));
    act(() => result.current.toggleSort("price"));
    expect(result.current.sorted.map((r) => r.price)).toEqual([500, 2000, 3500]);
  });

  it("switching to a new column resets direction to ascending", () => {
    const { result } = renderHook(() => useSortableData(rows));
    act(() => result.current.toggleSort("name"));
    act(() => result.current.toggleSort("name")); // now descending
    act(() => result.current.toggleSort("price")); // switch column
    expect(result.current.sorted.map((r) => r.price)).toEqual([500, 2000, 3500]);
  });
});
