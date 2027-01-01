# What the deployment needs to exist before it: the bucket, and where GitHub keeps its settings. The
# Workers, the database and the domain's DNS record are made by the deployment itself
# (scripts/deploy.ts).
#
# Run by hand, rarely. Terraform writes every value it manages to a state file, so no secret belongs
# here: see "Deployment" in the README.

terraform {
  required_version = ">= 1.10"

  required_providers {
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.30"
    }
    github = {
      source  = "integrations/github"
      version = "~> 6.13"
    }
  }
}

# Reads its token from CLOUDFLARE_API_TOKEN.
provider "cloudflare" {}

# Signs in as the `gh` command does.
provider "github" {
  owner = var.github_owner
}

# Every Practice Track and Score. There is no copy of them, so Terraform may not delete it.
resource "cloudflare_r2_bucket" "files" {
  account_id = var.cloudflare_account_id
  name       = "prova-files"
  # Counts only when the bucket is first created.
  location = var.location

  lifecycle {
    prevent_destroy = true
  }
}

data "github_user" "approver" {
  username = var.approver
}

# Only `main` can deploy, or read the secrets kept here, and each of the two deployments waits for the
# approver.
resource "github_repository_environment" "production" {
  repository  = var.github_repository
  environment = "production"

  reviewers {
    users = [data.github_user.approver.id]
  }
  # The approver may approve what they pushed themselves, but no one may skip the approval.
  prevent_self_review = false
  can_admins_bypass   = false

  deployment_branch_policy {
    protected_branches     = false
    custom_branch_policies = true
  }
}

resource "github_repository_environment_deployment_policy" "main" {
  repository     = var.github_repository
  environment    = github_repository_environment.production.environment
  branch_pattern = "main"
}

resource "github_actions_environment_variable" "account" {
  repository    = var.github_repository
  environment   = github_repository_environment.production.environment
  variable_name = "CLOUDFLARE_ACCOUNT_ID"
  value         = var.cloudflare_account_id
}

# On the repository, not the environment: CI reads it to decide whether to deploy at all.
resource "github_actions_variable" "domain" {
  repository    = var.github_repository
  variable_name = "APP_DOMAIN"
  value         = var.app_domain

  depends_on = [
    cloudflare_r2_bucket.files,
    github_repository_environment_deployment_policy.main,
    github_actions_environment_variable.account,
  ]
}
