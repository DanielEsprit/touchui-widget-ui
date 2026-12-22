import { config } from "../src/core/namespace";
import { Context, UnresolvedConditionError, evalCondition, isRendered } from "../src/core/context";

const ctx = new Context({ contentPath: "/content/x", dialogPath: "/apps/x/cq:dialog" });
const RC = "granite/ui/components/coral/foundation/renderconditions/";
const simple = (expression: unknown) => ({ "sling:resourceType": RC + "simple", expression });

describe("render conditions", () => {
    afterEach(() => {
        config.unresolvedConditions = "server";
    });

    it("evaluates literal simple conditions on both bases", () => {
        expect(evalCondition(simple(true), ctx)).toBe(true);
        expect(evalCondition(simple("false"), ctx)).toBe(false);
        expect(evalCondition({ "sling:resourceType": "granite/ui/components/foundation/renderconditions/simple", expression: "true" }, ctx)).toBe(true);
    });

    it("combines with not / and / or", () => {
        expect(evalCondition({ "sling:resourceType": RC + "not", a: simple(true) }, ctx)).toBe(false);
        expect(evalCondition({ "sling:resourceType": RC + "and", a: simple(true), b: simple(false) }, ctx)).toBe(false);
        expect(evalCondition({ "sling:resourceType": RC + "or", a: simple(true), b: simple(false) }, ctx)).toBe(true);
    });

    it("hands EL and server-only conditions to the server", () => {
        expect(() => evalCondition(simple("${cqDesign.x}"), ctx)).toThrow(UnresolvedConditionError);
        expect(() => evalCondition({ "sling:resourceType": "cq/gui/components/renderconditions/hasallowedstyles" }, ctx))
            .toThrow(UnresolvedConditionError);
    });

    it("can render unresolved conditions instead", () => {
        config.unresolvedConditions = "render";
        expect(evalCondition(simple("${cqDesign.x}"), ctx)).toBe(true);
    });

    it("honours hideResource and granite:hide", () => {
        expect(isRendered({ "sling:hideResource": true }, ctx)).toBe(false);
        expect(isRendered({ "granite:hide": "true" }, ctx)).toBe(false);
        expect(isRendered({ "granite:rendercondition": simple(false) }, ctx)).toBe(false);
        expect(isRendered({}, ctx)).toBe(true);
    });
});
