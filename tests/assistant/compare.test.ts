import { describe, expect, it } from "vitest";

import { isRight, wrongAmounts } from "./compare";

const DENTIST = "task 2027-01-05 16:00 by - for נועם: Dentist";
const FOOD = "expense 85 food_out must by נועה on 2027-01-03 at -: Pizza";

describe("scoring a real AI's answers", () => {
  it("016 SC-001 other words are right, other facts aren't", () => {
    expect(isRight([DENTIST], [DENTIST.replace("Dentist", "Dentist visit")])).toBe(true);
    expect(isRight([DENTIST], [DENTIST.replace("16:00", "04:00")])).toBe(false);
    expect(isRight([DENTIST], [DENTIST.replace("נועם", "-")])).toBe(false);
    expect(isRight([DENTIST], [])).toBe(false);
    expect(isRight([DENTIST], [DENTIST, FOOD])).toBe(false);
  });

  it("016 SC-001 items count by how many, in any order", () => {
    expect(isRight(["items a: milk, bread 2"], ["items a: breads 2, milk"])).toBe(true);
    expect(isRight(["items a: milk, bread 2"], ["items a: milk, bread"])).toBe(false);
    expect(isRight(["items a: milk"], ["items b: milk"])).toBe(false);
  });

  it("016 SC-001 another category counts only where the set says it may", () => {
    const leisure = FOOD.replace("food_out", "leisure");
    expect(isRight([FOOD], [leisure])).toBe(false);
    expect(isRight([FOOD], [leisure], ["leisure"])).toBe(true);
  });

  it("016 SC-001 finds an amount nobody wrote", () => {
    expect(wrongAmounts([FOOD], [FOOD])).toEqual([]);
    expect(wrongAmounts([FOOD], [FOOD.replace("85", "58")])).toEqual(["58"]);
    expect(wrongAmounts([FOOD], [`? confirm_amount ${FOOD}`])).toEqual([]);
  });
});
