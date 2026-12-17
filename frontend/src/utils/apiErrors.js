const RATE_LIMIT_PATTERN = /\b429\b|rate.?limit|too many requests/i;
const GENERIC_PROVIDER_ERROR =
  "A routing or weather provider could not complete this request. Please try again.";

function messageFromValue(value) {
  if (typeof value === "string" || typeof value === "number") {
    return String(value);
  }
  if (Array.isArray(value)) {
    return value.map(messageFromValue).filter(Boolean).join(" ");
  }
  if (value && typeof value === "object") {
    return Object.values(value).map(messageFromValue).filter(Boolean).join(" ");
  }
  return "";
}

function formatRetryDelay(seconds) {
  const totalMinutes = Math.ceil(seconds / 60);
  if (totalMinutes < 60) {
    return "about " + totalMinutes + " minute" + (totalMinutes === 1 ? "" : "s");
  }

  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (!minutes) return "about " + hours + " hour" + (hours === 1 ? "" : "s");
  return "about " + hours + " hour" + (hours === 1 ? "" : "s") + " and " +
    minutes + " minute" + (minutes === 1 ? "" : "s");
}

export function getApiErrorMessage(requestError) {
  const data = requestError.response?.data;
  if (!data || typeof data !== "object") {
    if (requestError.response?.status) {
      return "The request failed with status " + requestError.response.status + ". Please try again.";
    }
    return "Could not reach the routing service. Check your connection and try again.";
  }

  const backendError = messageFromValue(data.error);
  const backendDetail = messageFromValue(data.detail);
  const fieldErrors = messageFromValue(data.errors);
  const allMessages = [backendError, backendDetail, fieldErrors].filter(Boolean);

  if (requestError.response.status === 429 || RATE_LIMIT_PATTERN.test(allMessages.join(" "))) {
    const retryAfter = Number(data.retry_after_seconds);
    const retryMessage = Number.isFinite(retryAfter) && retryAfter > 0
      ? " Retry in " + formatRetryDelay(retryAfter) + "."
      : " Please try again later.";

    if (backendError && backendError !== GENERIC_PROVIDER_ERROR) {
      return backendError + retryMessage;
    }
    return "Weather forecasts are temporarily rate-limited." + retryMessage;
  }

  if (backendError && backendError !== GENERIC_PROVIDER_ERROR) {
    return backendError;
  }
  if (backendDetail) return backendDetail;
  if (fieldErrors) return fieldErrors;
  if (backendError) return backendError;

  return "The request failed with status " + requestError.response.status + ". Please try again.";
}
