import { SNSClient, PublishCommand } from "@aws-sdk/client-sns";
import { DynamoDBClient, PutItemCommand } from "@aws-sdk/client-dynamodb";
export async function handler() {
  const { LAT, LON, TOPIC, TABLE } = process.env;
  const response = await fetch(
    "https://api.open-meteo.com/v1/forecast?" +
      new URLSearchParams({
        latitude: LAT,
        longitude: LON,
        hourly: "snowfall,temperature_2m,visibility,wind_speed_10m",
        forecast_hours: 6,
      }),
  );
  if (!response.ok) throw Error("Forecast unavailable");
  const { hourly: h } = await response.json();
  const snow = h.snowfall.reduce((a, b) => a + b, 0);
  const factors = [
    snow >= 2,
    Math.min(...h.temperature_2m) <= 0,
    Math.min(...h.visibility) < 1000,
    Math.max(...h.wind_speed_10m) >= 40,
  ].filter(Boolean).length;
  const summary =
    "SETU six-hour weather watch at " +
    LAT +
    ", " +
    LON +
    ". " +
    factors +
    " thresholds crossed. Snow " +
    snow.toFixed(1) +
    " cm. Check official road conditions.";
  await new DynamoDBClient().send(
    new PutItemCommand({
      TableName: TABLE,
      Item: {
        id: { S: "weather-" + new Date().toISOString() },
        summary: { S: summary },
      },
    }),
  );
  if (factors >= 2)
    await new SNSClient().send(
      new PublishCommand({ TopicArn: TOPIC, Message: summary }),
    );
  return summary;
}
