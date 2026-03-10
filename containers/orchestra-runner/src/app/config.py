from pydantic import BaseModel


class Settings(BaseModel):
    linear_api_url: str = "https://api.linear.app/graphql"
    default_model: str = "gpt_4_1"

