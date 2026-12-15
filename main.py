from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import numpy as np
from sklearn.linear_model import LogisticRegression
import os
from google import genai

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# 1. Train lightweight Return Risk Model (Features: [price, category_code, past_returns, rating])
X_train = np.array([
    [500, 1, 0, 4.8], [3500, 2, 4, 2.5], [1200, 1, 1, 4.2],
    [4500, 2, 5, 2.1], [800, 3, 0, 4.9], [2800, 2, 3, 3.0]
])
y_train = np.array([0, 1, 0, 1, 0, 1])  # 0 = Low Risk, 1 = High Return Risk
risk_model = LogisticRegression().fit(X_train, y_train)

class RiskInput(BaseModel):
    price: float
    category_code: int  # 1: Electronics, 2: Fashion/Shoes, 3: Home
    past_returns: int
    rating: float

class TwinInput(BaseModel):
    history: list[str]
    query: str

@app.post("/predict-return-risk")
def predict_risk(data: RiskInput):
    features = np.array([[data.price, data.category_code, data.past_returns, data.rating]])
    prob = risk_model.predict_proba(features)[0][1]
    level = "High Risk" if prob > 0.6 else ("Medium Risk" if prob > 0.35 else "Low Risk")
    tip = "Check size chart & fabric details carefully before ordering." if prob > 0.5 else "Great match! Low historical return rate."
    return {"risk_percentage": round(prob * 100, 1), "risk_level": level, "tip": tip}

@app.post("/ai-shopping-twin")
def shopping_twin(data: TwinInput):
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        # Fallback smart response if API key isn't set yet
        return {
            "reply": f"Based on your interest in {', '.join(data.history) or 'trending items'}, I recommend checking our top-rated items matching '{data.query}' with low return risk!"
        }
    client = genai.Client(api_key=api_key)
    prompt = f"You are an AI Shopping Twin. User's past shopping history: {data.history}. User asks: '{data.query}'. Recommend personalized products concisely."
    response = client.models.generate_content(model="gemini-2.5-flash", contents=prompt)
    return {"reply": response.text}