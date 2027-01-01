variable "cloudflare_account_id" {
  description = "The Cloudflare account that holds everything."
  type        = string

  validation {
    condition     = can(regex("^[0-9a-f]{32}$", var.cloudflare_account_id))
    error_message = "An account ID is 32 letters and digits, from the account's overview in the Cloudflare dashboard."
  }
}

variable "app_domain" {
  description = "Where the app is served, such as prova.example.org. Its zone must already be on the Cloudflare account."
  type        = string

  validation {
    condition     = can(regex("^([a-z0-9]([a-z0-9-]*[a-z0-9])?\\.)+[a-z]{2,}$", var.app_domain))
    error_message = "Only the host name, with no https:// or slash."
  }
}

variable "location" {
  description = "Where the files are kept: oc, apac, weur, eeur, wnam or enam. LOCATION_HINT in the backend's wrangler.jsonc is the same choice for the database."
  type        = string
  default     = "oc"
}

variable "github_owner" {
  description = "Whose repository deploys the app."
  type        = string
  default     = "CharlesEkkel"
}

variable "github_repository" {
  description = "The repository that deploys the app."
  type        = string
  default     = "prova"
}

variable "approver" {
  description = "The GitHub user who must approve each deployment."
  type        = string
  default     = "CharlesEkkel"
}
