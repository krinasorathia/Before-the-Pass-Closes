import { planTrip } from "./index.mjs";
export async function handler(event) {
  if (!event.requestContext?.http) return planTrip(event);
  try {
    return {
      statusCode: 200,
      body: JSON.stringify(planTrip(JSON.parse(event.body))),
    };
  } catch {
    return { statusCode: 400, body: "Invalid planner input" };
  }
}
