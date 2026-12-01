import { assert, it } from "@effect/vitest";
import { Context, Effect, Layer } from "effect";

class Greeting extends Context.Service<
  Greeting,
  { readonly greet: (name: string) => string }
>()("Greeting") {
  static readonly layer = Layer.succeed(Greeting, {
    greet: (name) => `Hello, ${name}`,
  });
}

it.effect("resolves a service from its layer", () =>
  Effect.gen(function* resolvesService() {
    const greeting = yield* Greeting;
    assert.strictEqual(greeting.greet("world"), "Hello, world");
  }).pipe(Effect.provide(Greeting.layer))
);
