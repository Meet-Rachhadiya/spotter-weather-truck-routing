export function localDateTimeInputValue(date) {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 16);
}

export function elapsedHours(arrival, departure) {
  return (new Date(arrival) - new Date(departure)) / 3_600_000;
}
