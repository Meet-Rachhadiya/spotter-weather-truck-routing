import axios from "axios";

const routeApi = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://127.0.0.1:8000/api",
});

export async function fetchRoutes(payload) {
  const { data } = await routeApi.post("/routes/", payload);
  return data;
}
